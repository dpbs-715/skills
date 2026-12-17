import { lstat, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'

import { readAgentManifests, roleSkillNames, type AgentManifest } from './agentManifests.ts'
import { localSkillSources, vendors } from './config.ts'
import { publishDirectories } from './publication.ts'
import { sourceNames } from './skillRegistry.ts'
import type { AgentFormat } from './metaTypes.ts'
import { ensureLink, type LinkResult, pruneLinks } from './symlink.ts'
import { pathExists, repoRoot } from './utils.ts'

const formats: readonly AgentFormat[] = ['claude', 'kimi-code', 'opencode', 'pi', 'antigravity']
export const GENERATED_AGENTS_DIR = join('generated', 'agents')
export const GENERATED_AGENT_INDEX = join(GENERATED_AGENTS_DIR, 'INDEX.md')

async function readAgent(root: string, manifest: AgentManifest) {
  const directory = join('agents', manifest.name)
  for (const rule of manifest.rules) {
    const path = resolve(root, rule)
    if (!rule.startsWith('rules/') || !rule.endsWith('.md') || !await pathExists(path)
      || !(await lstat(path)).isFile() || !(await realpath(path)).startsWith(join(await realpath(root), 'rules') + sep))
      throw new Error(`${directory}/agent.json: invalid rule ${rule}; reference an existing Markdown file under rules/.`)
  }
  const body = (await readFile(join(root, directory, 'AGENT.md'), 'utf8')).trim()
  if (!body) throw new Error(`Empty agent instructions: ${directory}/AGENT.md`)
  return { manifest, body }
}

function link(label: string, path: string): string {
  return `[${label}](${path.includes(' ') ? `<${path}>` : path})`
}

function renderAgent(root: string, agent: { manifest: AgentManifest, body: string }, format: AgentFormat): string {
  const { manifest, body } = agent
  const frontmatter = [
    '---',
    `name: ${manifest.name}`,
    `description: ${JSON.stringify(manifest.description)}`,
  ]
  // Claude's skills field loads entire bundles. A manifest entry only advertises a capability.
  if (format === 'opencode')
    frontmatter.push('mode: subagent')
  if (format === 'antigravity')
    frontmatter.push('subagent: true', 'mainAgent: false')
  frontmatter.push('---')

  const rules = manifest.rules.map(rule => `- ${link(rule, join(root, rule))}`).join('\n')
  const skillList = (names: string[]) => names.map(name => `- ${link(name, join(root, 'generated', name, 'SKILL.md'))}`).join('\n')
  const sections = [
    frontmatter.join('\n'), body,
    '## Shared rules',
    'Follow workspace instructions. Batch-read missing rule entries, then all matching topic bodies before drafting. Reuse loaded content; an index alone is not topic guidance.',
    rules,
    '## On-demand skills',
    'These links are not a preload list. Load only matching skills not already in context. Respect explicit-request triggers and project permissions; a role assignment does not authorize external actions.',
    skillList(manifest.skills),
    manifest.agentOnlySkills?.length ? '## Agent-only skills' : '',
    skillList(manifest.agentOnlySkills ?? []),
    'Return a concise, self-contained result to the delegating agent. Include the role name, task outcome, skills actually used, deliverables, and checks or blockers.',
  ]
  return `${sections.filter(Boolean).join('\n\n')}\n`
}

function agentIndex(root: string, manifests: AgentManifest[]): string | undefined {
  if (manifests.length === 0)
    return undefined

  const roles = manifests.map(({ name, description, rules, skills, agentOnlySkills = [] }) => {
    const instructions = link('AGENT.md', join(root, 'agents', name, 'AGENT.md'))
    return [
      `- **${name}**: ${description.trim().replace(/\s+/g, ' ')}`,
      `  Read together: ${[instructions, ...rules].join(', ')}`,
      skills.length && `  On demand: ${skills.join(', ')}`,
      agentOnlySkills.length && `  Role only: ${agentOnlySkills.join(', ')}`,
    ].filter(Boolean).join('\n')
  })
  return `# Repository Roles\n\nGenerated from agents/*/agent.json. Use only matching rows. Resolve rules from \`${root}\`. Read only triggered skills at \`generated/<name>/SKILL.md\` under the same root.\n\n${roles.join('\n\n')}\n`
}

export async function expectedAgentOutput(root = repoRoot(), registered = sourceNames({ localSkillSources, vendors })) {
  const manifests = await readAgentManifests(root)
  roleSkillNames(manifests, registered)
  const agents = await Promise.all(manifests.map(manifest => readAgent(root, manifest)))
  const files = formats.flatMap(format => agents.map(agent => ({
    content: renderAgent(root, agent, format),
    format,
    name: agent.manifest.name,
  })))
  return { files, index: agentIndex(root, manifests) }
}

export async function renderAgents(root = repoRoot()): Promise<string[]> {
  return publishDirectories(join(root, 'generated'), ['agents'], stage => stageAgents(root, stage))
}

export async function stageAgents(root: string, stage: string): Promise<string[]> {
  const { files, index } = await expectedAgentOutput(root)
  const directory = join(stage, 'agents')
  await mkdir(directory)
  if (files.length === 0)
    return []

  for (const format of formats) {
    const targetDir = join(directory, format)
    await mkdir(targetDir, { recursive: true })
    for (const file of files.filter(file => file.format === format))
      await writeFile(join(targetDir, `${file.name}.md`), file.content)
  }

  if (index !== undefined)
    await writeFile(join(directory, 'INDEX.md'), index)
  return files.filter(file => file.format === formats[0]).map(file => file.name)
}

export async function createAgentLinks(options: {
  format: AgentFormat
  names: readonly string[]
  root?: string
  target: string
}): Promise<LinkResult[]> {
  const { format, names, root = repoRoot(), target } = options
  const sourceDir = join(root, GENERATED_AGENTS_DIR, format)
  await mkdir(target, { recursive: true })
  const results: LinkResult[] = []
  for (const name of names) {
    const status = await ensureLink(join(sourceDir, `${name}.md`), join(target, `${name}.md`), {
      replaceFrom: [join(root, GENERATED_AGENTS_DIR)],
    })
    results.push({ name: `${name}.md`, target, status })
  }
  results.push(...await pruneLinks(target, new Set(names.map(name => `${name}.md`)), sourceDir))
  return results
}

export async function removeAgentLinks(options: {
  format: AgentFormat
  root?: string
  target: string
}): Promise<LinkResult[]> {
  const { format, root = repoRoot(), target } = options
  return pruneLinks(target, new Set(), join(root, GENERATED_AGENTS_DIR, format))
}
