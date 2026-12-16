import { access, readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { validateMetadata } from './skillMetadata.ts'
import { validateVendors } from './vendorValidation.ts'

import {
  agentOnlySkills as defaultAgentOnlySkills,
  installableSkills as defaultInstallableSkills,
  localSkillSources as defaultLocalSkillSources,
  vendors as defaultVendors,
} from './config.ts'
import { expectedAgentOutput, GENERATED_AGENT_INDEX, GENERATED_AGENTS_DIR } from './agents.ts'
import { sourceNames } from './skillRegistry.ts'
import type { DirectorySkillSource, LocalSkillSource, VendorSkillMeta } from './metaTypes.ts'
import {
  GENERATED_SKILLS_DIR,
  checkDocumentEntry,
  listSkillBundleFiles,
  renderDocumentSkill,
  renderSkillBundleFile,
  SKILL_FILE,
} from './skillRendering.ts'
import { pathExists, repoRoot } from './utils.ts'
import { readTeams } from './teams.ts'
import { localMarkdownReferences } from './markdownReferences.ts'
import { validateSourceEvaluations } from './skillEvaluations.ts'

export type ValidationIssueCode =
  | 'missing-directory-skill'
  | 'missing-document-source'
  | 'missing-generated-skill'
  | 'stale-generated-skill'
  | 'missing-generated-resource'
  | 'stale-generated-resource'
  | 'unexpected-generated-resource'
  | 'missing-installable-skill'
  | 'missing-agent-only-skill'
  | 'missing-frontmatter'
  | 'invalid-frontmatter'
  | 'invalid-frontmatter-field'
  | 'missing-frontmatter-field'
  | 'skill-name-mismatch'
  | 'missing-absolute-path'
  | 'missing-markdown-reference'
  | 'invalid-agent'
  | 'missing-generated-agent'
  | 'stale-generated-agent'
  | 'unexpected-generated-agent'
  | 'invalid-vendor'
  | 'unlocked-vendor'
  | 'dirty-vendor'
  | 'invalid-sync-info'
  | 'possible-resource-reference'
  | 'unexpected-generated-skill'
  | 'invalid-registration'
  | 'invalid-team'
  | 'invalid-evaluation'

export interface ValidationIssue {
  severity?: 'warning' | 'error'
  code: ValidationIssueCode
  message: string
  path: string
}

export interface ValidationResult {
  issues: ValidationIssue[]
  ok: boolean
}

export interface ValidationOptions {
  agentOnlySkills?: readonly string[]
  installableSkills?: readonly string[]
  localSkillSources?: readonly LocalSkillSource[]
  vendors?: Record<string, VendorSkillMeta>
  root?: string
}

function addIssue(
  issues: ValidationIssue[],
  code: ValidationIssueCode,
  path: string,
  message: string,
): void {
  issues.push({ code, message, path })
}

async function validateReferences(
  root: string,
  sourcePath: string,
  content: string,
  issues: ValidationIssue[],
): Promise<void> {
  for (const reference of localMarkdownReferences(content, join(root, sourcePath), root)) {
    try { await access(reference.path) }
    catch {
      addIssue(
        issues,
        reference.kind === 'backtick' ? 'missing-absolute-path' : 'missing-markdown-reference',
        sourcePath,
        `Referenced repo path is missing or inaccessible: ${reference.path}; restore the file or correct the source reference and re-link.`,
      )
    }
  }
}

async function validateDirectorySkillSource(
  root: string,
  source: DirectorySkillSource,
  issues: ValidationIssue[],
): Promise<void> {
  const sourceDir = join(root, source.path)
  const sourceRelPath = join(source.path, SKILL_FILE)
  if (!await pathExists(join(root, sourceRelPath))) {
    addIssue(issues, 'missing-directory-skill', sourceRelPath, `Missing configured directory skill: ${sourceRelPath}`)
    return
  }

  const generatedDir = join(root, GENERATED_SKILLS_DIR, source.name)
  const expectedFiles = await listSkillBundleFiles(sourceDir)
  const actualFiles = await pathExists(generatedDir) ? await listSkillBundleFiles(generatedDir) : []
  const actualPaths = new Set(actualFiles)
  for (const path of expectedFiles) {
    const sourcePath = join(source.path, path)
    const generatedRelPath = join(GENERATED_SKILLS_DIR, source.name, path)
    const expected = renderSkillBundleFile(path, await readFile(join(root, sourcePath)), root)
    const markdown = path.toLowerCase().endsWith('.md')
    if (markdown)
      await validateReferences(root, sourcePath, expected.toString('utf8'), issues)

    if (!actualPaths.has(path)) {
      addIssue(
        issues,
        path === SKILL_FILE ? 'missing-generated-skill' : 'missing-generated-resource',
        generatedRelPath,
        `Missing generated file; run pnpm skills link: ${generatedRelPath}`,
      )
      continue
    }

    const actual = await readFile(join(root, generatedRelPath))
    if (markdown)
      await validateReferences(root, generatedRelPath, actual.toString('utf8'), issues)
    if (!actual.equals(expected)) {
      addIssue(
        issues,
        path === SKILL_FILE ? 'stale-generated-skill' : 'stale-generated-resource',
        generatedRelPath,
        `Generated file is stale; run pnpm skills link: ${generatedRelPath}`,
      )
    }
  }

  const expectedPaths = new Set(expectedFiles)
  for (const path of actualFiles) {
    if (!expectedPaths.has(path)) {
      const generatedRelPath = join(GENERATED_SKILLS_DIR, source.name, path)
      addIssue(issues, 'unexpected-generated-resource', generatedRelPath, `Generated file has no matching source; run pnpm skills link: ${generatedRelPath}`)
    }
  }
}

async function validateLocalSkillSources(
  root: string,
  localSkillSources: readonly LocalSkillSource[],
  issues: ValidationIssue[],
): Promise<void> {
  for (const source of localSkillSources) {
    for (const issue of await validateSourceEvaluations(root, source))
      addIssue(issues, 'invalid-evaluation', relative(root, issue.path), issue.message)

    if (source.kind === 'directory') {
      await validateDirectorySkillSource(root, source, issues)
      continue
    }

    const generatedRelPath = join(GENERATED_SKILLS_DIR, source.name, SKILL_FILE)
    const generatedPath = join(root, generatedRelPath)
    const sourcePath = join(root, source.source)
    if (!await pathExists(sourcePath)) {
      addIssue(
        issues,
        'missing-document-source',
        source.source,
        `Missing configured document source: ${source.source}. ${source.source === 'knowledge/INDEX.md' ? 'Run pnpm skills note reindex, then pnpm skills link.' : 'Restore the source or correct its registration.'}`,
      )
      continue
    }

    try { await checkDocumentEntry(root, source) }
    catch (error) { addIssue(issues, 'invalid-registration', source.entry ?? source.source, String(error)) }
    const expected = renderDocumentSkill(source, await readFile(sourcePath, 'utf-8'), root)
    await validateReferences(root, source.source, expected, issues)
    if (!await pathExists(generatedPath)) {
      addIssue(
        issues,
        'missing-generated-skill',
        generatedRelPath,
        `Missing generated skill from source: ${generatedRelPath}`,
      )
      continue
    }

    const actual = await readFile(generatedPath, 'utf-8')
    await validateReferences(root, generatedRelPath, actual, issues)
    const directory = join(GENERATED_SKILLS_DIR, source.name)
    for (const file of await readdir(join(root, directory))) {
      if (file !== SKILL_FILE && file !== '.DS_Store')
        addIssue(issues, 'unexpected-generated-resource', join(directory, file), 'Document skills only emit SKILL.md; run pnpm skills link.')
    }

    if (actual !== expected) {
      addIssue(
        issues,
        'stale-generated-skill',
        generatedRelPath,
        `Generated skill is stale; run pnpm skills link to refresh ${generatedRelPath}`,
      )
    }
  }
}

async function validateInstallableSkills(
  root: string,
  installableSkills: readonly string[],
  issues: ValidationIssue[],
): Promise<void> {
  for (const name of installableSkills) {
    const relPath = join(GENERATED_SKILLS_DIR, name, SKILL_FILE)
    if (!await pathExists(join(root, relPath))) {
      addIssue(
        issues,
        'missing-installable-skill',
        relPath,
        `Missing configured installable skill: ${relPath}`,
      )
    }
  }
}

async function validateAgentOnlySkills(
  root: string,
  agentOnlySkills: readonly string[],
  issues: ValidationIssue[],
): Promise<void> {
  for (const name of agentOnlySkills) {
    const relPath = join(GENERATED_SKILLS_DIR, name, SKILL_FILE)
    if (!await pathExists(join(root, relPath))) {
      addIssue(
        issues,
        'missing-agent-only-skill',
        relPath,
        `Missing configured agent-only skill; run pnpm skills sync or pnpm skills link: ${relPath}`,
      )
    }
  }
}

async function validateAgents(root: string, issues: ValidationIssue[], registered: string[]): Promise<void> {
  let expected: Array<{ content: string, path: string }>
  try {
    const { files, index } = await expectedAgentOutput(root, registered)
    expected = files.map(agent => ({
      content: agent.content,
      path: join(GENERATED_AGENTS_DIR, agent.format, `${agent.name}.md`),
    }))
    if (index !== undefined)
      expected.push({ content: index, path: GENERATED_AGENT_INDEX })
  }
  catch (error) {
    addIssue(issues, 'invalid-agent', 'agents', error instanceof Error ? error.message : String(error))
    return
  }

  const expectedPaths = new Set<string>()
  for (const agent of expected) {
    const relPath = agent.path
    expectedPaths.add(relPath)
    const path = join(root, relPath)
    if (!await pathExists(path)) {
      addIssue(issues, 'missing-generated-agent', relPath, `Missing generated agent; run pnpm skills link: ${relPath}`)
    }
    else if (await readFile(path, 'utf8') !== agent.content) {
      addIssue(issues, 'stale-generated-agent', relPath, `Generated agent is stale; run pnpm skills link: ${relPath}`)
    }
  }

  const generatedDir = join(root, GENERATED_AGENTS_DIR)
  if (!await pathExists(generatedDir))
    return

  const entries = await readdir(generatedDir, { recursive: true, withFileTypes: true })
  const actualPaths = entries
    .filter(entry => (entry.isFile() || entry.isSymbolicLink()) && entry.name !== '.DS_Store')
    .map(entry => relative(root, join(entry.parentPath, entry.name)))
    .sort()
  for (const relPath of actualPaths) {
    if (!expectedPaths.has(relPath))
      addIssue(issues, 'unexpected-generated-agent', relPath, `Generated agent has no matching source; run pnpm skills link: ${relPath}`)
  }
}

async function validateTeams(root: string, issues: ValidationIssue[]): Promise<void> {
  try {
    await readTeams(root)
  }
  catch (error) {
    addIssue(issues, 'invalid-team', 'teams', error instanceof Error ? error.message : String(error))
  }
}

async function validateSkillFrontmatter(
  root: string,
  expected: Set<string>,
  issues: ValidationIssue[],
): Promise<void> {
  const skillsDir = join(root, GENERATED_SKILLS_DIR)
  if (!await pathExists(skillsDir))
    return

  const entries = await readdir(skillsDir, { withFileTypes: true })
  for (const entry of entries) {
    if (!entry.isDirectory() && entry.name !== '.DS_Store')
      addIssue(issues, 'unexpected-generated-resource', join(GENERATED_SKILLS_DIR, entry.name), 'Unexpected file or link at the bundle root; inspect ownership before removing it.')
    if (entry.isDirectory() && entry.name.startsWith('.sync-'))
      addIssue(issues, 'unexpected-generated-resource', join(GENERATED_SKILLS_DIR, entry.name), 'Pending sync or recovery data; check for running operations and recover backups before removal.')
  }
  const skillDirs = entries
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()

  for (const name of skillDirs) {
    const relPath = join(GENERATED_SKILLS_DIR, name, SKILL_FILE)
    const skillPath = join(root, relPath)
    if (name === 'agents' || name.startsWith('.sync-')) continue
    if (!expected.has(name))
      addIssue(issues, 'unexpected-generated-skill', join(GENERATED_SKILLS_DIR, name), 'No matching registration; preview pnpm skills cleanup and inspect before removal.')
    if (!await pathExists(skillPath)) continue
    try { validateMetadata(await readFile(skillPath, 'utf-8'), name, relPath, issues) }
    catch (error) { addIssue(issues, 'invalid-frontmatter', relPath, `Check the generated entry file: ${error}`) }
  }
}

export async function validateSkills({
  agentOnlySkills = defaultAgentOnlySkills,
  installableSkills = defaultInstallableSkills,
  localSkillSources = defaultLocalSkillSources,
  root = repoRoot(),
  vendors = root === repoRoot() ? defaultVendors : {},
}: ValidationOptions = {}): Promise<ValidationResult> {
  const issues: ValidationIssue[] = []
  const expected = new Set<string>()
  const names = sourceNames({ localSkillSources, vendors })
  for (const name of names) {
    if (expected.has(name)) addIssue(issues, 'invalid-registration', name, 'Duplicate output skill; keep a single source registration.')
    expected.add(name)
  }
  await validateLocalSkillSources(root, localSkillSources, issues)
  await validateVendors(root, vendors, issues)
  await validateInstallableSkills(root, installableSkills, issues)
  await validateAgentOnlySkills(root, agentOnlySkills, issues)
  await validateSkillFrontmatter(root, expected, issues)
  await validateAgents(root, issues, names)
  await validateTeams(root, issues)

  return {
    issues,
    ok: issues.every(issue => issue.severity === 'warning'),
  }
}
