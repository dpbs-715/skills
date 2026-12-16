import { cp, lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

import { localSkillSources as defaultLocalSkillSources } from './config.ts'
import type { DocumentSkillSource, LocalSkillSource } from './metaTypes.ts'
import { stageAgents } from './agents.ts'
import { publishDirectories } from './publication.ts'
import { validateMetadata } from './skillMetadata.ts'
import type { ValidationIssue } from './validation.ts'
import { assertOwnedDirectory, pathExists, repoRoot } from './utils.ts'

export const REPO_ROOT_TOKEN = '{{REPO_ROOT}}'

export const GENERATED_SKILLS_DIR = 'generated'
export const SKILL_FILE = 'SKILL.md'

interface RenderLocalSkillSourcesOptions {
  localSkillSources?: readonly LocalSkillSource[]
  root?: string
}

export async function listSkillBundleFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true })
  return entries
    .filter(entry => entry.isFile())
    .map(entry => relative(directory, join(entry.parentPath, entry.name)))
    .sort()
}

export function renderSkillBundleFile(path: string, content: Buffer, root: string): Buffer {
  return path.toLowerCase().endsWith('.md')
    ? Buffer.from(content.toString('utf8').replaceAll(REPO_ROOT_TOKEN, root))
    : content
}

function resolveDocumentLinks(content: string, root: string, sourcePath: string): string {
  const sourceDir = dirname(join(root, sourcePath))

  return content
    .replaceAll(REPO_ROOT_TOKEN, root)
    .replace(/\]\(([^)]+)\)/g, (link, target: string) => {
      const trimmedTarget = target.trim()
      if (
        isAbsolute(trimmedTarget)
        || trimmedTarget.startsWith('#')
        || /^[a-z][a-z\d+.-]*:/i.test(trimmedTarget)
      )
        return link

      const absoluteTarget = resolve(sourceDir, trimmedTarget)
      return `](${absoluteTarget.includes(' ') ? `<${absoluteTarget}>` : absoluteTarget})`
    })
}

export function renderDocumentSkill(
  source: DocumentSkillSource,
  sourceContent: string,
  root: string,
): string {
  const metadata = source.shortDescription
    ? `metadata:\n  short-description: ${JSON.stringify(source.shortDescription)}\n`
    : ''
  const instructions = source.instructions.join('\n\n')
  const documentBody = resolveDocumentLinks(sourceContent, root, source.source)
    .replace(/^# [^\n]+\n+/, '')
    .trim()

  return `---
name: ${source.name}
description: ${JSON.stringify(source.description)}
${metadata}---

# ${source.title}

Source: \`${join(root, source.source)}\`.

${instructions}

${documentBody}
`
}

async function renderDirectorySkill(root: string, source: LocalSkillSource, skillDir: string): Promise<void> {
  if (source.kind !== 'directory')
    throw new Error(`Expected directory skill source: ${source.name}`)

  const sourceDir = join(root, source.path)
  const sourcePath = join(sourceDir, SKILL_FILE)
  if (!await pathExists(sourcePath))
    throw new Error(`Missing configured directory skill: ${source.path}/${SKILL_FILE}`)

  // cp preserves a linked root; writing expanded Markdown would then mutate its source.
  await assertOwnedDirectory(sourceDir)
  if (!(await lstat(sourcePath)).isFile()) throw new Error(`Not a regular skill entry: ${sourcePath}`)
  await cp(sourceDir, skillDir, { recursive: true })
  for (const path of await listSkillBundleFiles(sourceDir)) {
    if (!path.toLowerCase().endsWith('.md'))
      continue
    const content = await readFile(join(sourceDir, path))
    await writeFile(join(skillDir, path), renderSkillBundleFile(path, content, root))
  }
}

export async function checkDocumentEntry(root: string, source: DocumentSkillSource) {
  if (!source.entry) return
  const text = await readFile(join(root, source.entry), 'utf8')
  const reference = `${REPO_ROOT_TOKEN}/${GENERATED_SKILLS_DIR}/${source.name}/${SKILL_FILE}`
  if (!text.includes(reference)) throw new Error(`${source.entry}: short entry must reference ${reference}`)
}

async function renderDocumentSkillSource(root: string, source: LocalSkillSource, skillDir: string): Promise<void> {
  if (source.kind !== 'document')
    throw new Error(`Expected document skill source: ${source.name}`)

  if (!await pathExists(join(root, source.source)))
    throw new Error(`Missing configured document source: ${source.source}`)

  await checkDocumentEntry(root, source)
  await mkdir(skillDir)
  const sourceContent = await readFile(join(root, source.source), 'utf-8')
  await writeFile(
    join(skillDir, SKILL_FILE),
    renderDocumentSkill(source, sourceContent, root),
  )
}

export function resolveRenderedInstructionSources(
  localSkillSources: readonly LocalSkillSource[],
  skillNames: readonly string[],
): Array<{ skill: string, source: string }> {
  const byName = new Map(localSkillSources.map(source => [source.name, source]))

  return skillNames.map((skill) => {
    const source = byName.get(skill)
    if (!source)
      throw new Error(`Missing configured instruction skill: ${skill}`)
    if (source.kind !== 'document')
      throw new Error(`Instruction skill must be document-backed: ${skill}`)
    return { skill, source: join(GENERATED_SKILLS_DIR, skill, SKILL_FILE) }
  })
}

export async function renderLocalSkillSources({
  root = repoRoot(),
  localSkillSources = defaultLocalSkillSources,
}: RenderLocalSkillSourcesOptions = {}): Promise<string[]> {
  const names = localSkillSources.map(source => source.name)
  return publishDirectories(join(root, GENERATED_SKILLS_DIR), names, async stage => {
    await stageSkills(root, stage, localSkillSources)
    return [...names].sort((a, b) => a.localeCompare(b))
  })
}

async function stageSkills(root: string, stage: string, sources: readonly LocalSkillSource[]) {
  for (const source of sources) {
    const directory = join(stage, source.name)
    if (source.kind === 'directory') await renderDirectorySkill(root, source, directory)
    else await renderDocumentSkillSource(root, source, directory)
    const issues: ValidationIssue[] = []
    const entry = join(source.name, SKILL_FILE)
    validateMetadata(await readFile(join(stage, entry), 'utf8'), source.name, entry, issues)
    if (issues.length) throw new Error(`${entry}: ${issues.map(issue => issue.message).join(' ')}`)
  }
}

/** Both link modes install one generation of skills and roles. */
export async function renderLocalInstallation({
  root = repoRoot(), localSkillSources = defaultLocalSkillSources,
}: RenderLocalSkillSourcesOptions = {}): Promise<string[]> {
  const names = [...localSkillSources.map(source => source.name), 'agents']
  return publishDirectories(join(root, GENERATED_SKILLS_DIR), names, async stage => {
    await stageSkills(root, stage, localSkillSources)
    return stageAgents(root, stage)
  })
}
