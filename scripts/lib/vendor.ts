import { copyFile, lstat, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, posix, relative, resolve } from 'node:path'

import { vendors as defaultVendors } from './config.ts'
import { isRepoPath } from './markdownReferences.ts'
import type { VendorSkillMeta } from './metaTypes.ts'
import { assertVendorMappings } from './skillRegistry.ts'
import { validateMetadata } from './skillMetadata.ts'
import type { ValidationIssue } from './validation.ts'
import { GENERATED_SKILLS_DIR, SKILL_FILE } from './skillRendering.ts'
import { assertOwnedDirectory, execFileText, pathExists, repoRoot } from './utils.ts'

export type { VendorSkillMeta }

export interface SyncResult {
  vendor: string
  sourceSkill: string
  outputSkill: string
  status: 'missing-skill' | 'missing-vendor' | 'synced' | 'skipped'
  reason?: string
}

export interface VendorBundle {
  outputSkill: string
  source: string
  repository: string
  files: Map<string, string>
}

interface SyncVendorSkillsOptions {
  resolveGitSha?: (path: string) => Promise<string | null>
  root?: string
  vendors?: Record<string, VendorSkillMeta>
  afterPublish?: () => Promise<void>
}

export function syncInfo(bundle: VendorBundle, sha: string): string {
  return `# Sync Info

- **Source:** \`${bundle.source}\`
- **Repository:** ${bundle.repository}
- **Git SHA:** \`${sha}\`
`
}

async function collectFiles(source: string, path: string, files: Map<string, string>): Promise<void> {
  const file = join(source, path)
  const stat = await lstat(file)
  if (stat.isFile()) {
    files.set(path, file)
    return
  }
  if (!stat.isDirectory())
    throw new Error(`Expected regular package file or directory, not a link or special file: ${file}`)
  for (const entry of (await readdir(file)).sort())
    await collectFiles(source, join(path, entry), files)
}

/** The one package inventory used by both publication and read-only validation. */
export async function vendorBundle(root: string, name: string, vendor: VendorSkillMeta, sourceSkill: string): Promise<VendorBundle> {
  const checkout = resolve(root, 'vendor', name)
  const source = resolve(checkout, vendor.skillsDir ?? 'skills', sourceSkill)
  if (!isRepoPath(checkout, source) || relative(checkout, source).split(/[\\/]/).includes('.git'))
    throw new Error(`Invalid package path for ${name}: ${source}`)
  for (let dir = source; dir !== dirname(checkout); dir = dirname(dir)) {
    if (!(await lstat(dir)).isDirectory())
      throw new Error(`Expected package directory, not a link: ${dir}`)
  }
  let entries: readonly string[]
  if (source === checkout) {
    const files = vendor.rootSkillFiles
    if (!files?.includes(SKILL_FILE) || files.some(file => basename(file) !== file || ['', '.', '..', '.git'].includes(file)))
      throw new Error(`rootSkillFiles for ${checkout} must include ${SKILL_FILE} and name individual top-level package entries.`)
    entries = files
  }
  else {
    entries = await readdir(source)
  }
  const files = new Map<string, string>()
  for (const entry of entries)
    await collectFiles(source, entry, files)
  if (!files.has(SKILL_FILE))
    throw Object.assign(new Error(`Missing entry file: ${join(source, SKILL_FILE)}`), { code: 'ENOENT' })
  if (files.has('SYNC.md'))
    throw new Error(`Reserved metadata path: ${join(source, 'SYNC.md')}`)

  for (const entry of (await readdir(checkout)).sort()) {
    const match = /^(LICENSE|NOTICE)(?:\.(?:txt|md))?$/i.exec(entry)
    if (!match) continue
    let target = `${match[1].toUpperCase()}.md`
    const file = join(checkout, entry)
    if (!(await lstat(file)).isFile())
      throw new Error(`Expected regular attribution file: ${file}`)
    if (files.get(target) === file) continue
    if (files.has(target)) target = `upstream-${entry}`
    if (files.has(target)) throw new Error(`Conflicting attribution: ${target}`)
    files.set(target, file)
  }
  return { outputSkill: vendor.skills[sourceSkill], source: posix.join('vendor', name, vendor.skillsDir ?? 'skills', sourceSkill), repository: vendor.source, files }
}

/** Prepare an entire source before replacing any of its bundles. Keep backups until the gitlink is saved. */
async function publish(root: string, bundles: VendorBundle[], sha: string, afterPublish?: () => Promise<void>): Promise<void> {
  const generated = join(root, GENERATED_SKILLS_DIR)
  await mkdir(generated, { recursive: true })
  await assertOwnedDirectory(generated)
  const stage = await mkdtemp(join(generated, '.sync-'))
  const replaced: { target: string, backup?: string }[] = []
  try {
    for (const bundle of bundles) {
      const output = join(stage, bundle.outputSkill)
      for (const [path, file] of bundle.files) {
        await mkdir(dirname(join(output, path)), { recursive: true })
        await copyFile(file, join(output, path))
      }
      const issues: ValidationIssue[] = []
      const entry = join(bundle.source, SKILL_FILE)
      validateMetadata(await readFile(join(output, SKILL_FILE), 'utf8'), bundle.outputSkill, entry, issues)
      if (issues.length) throw new Error(`${entry}: ${issues.map(issue => issue.message).join(' ')}`)
      await writeFile(join(output, 'SYNC.md'), syncInfo(bundle, sha))
    }
    for (const { outputSkill } of bundles) {
      const target = join(generated, outputSkill)
      const backup = await pathExists(target) ? join(stage, `.previous-${outputSkill}`) : undefined
      if (backup) {
        if (!(await lstat(target)).isDirectory()) throw new Error(`Refusing to replace non-directory: ${target}`)
        await rename(target, backup)
      }
      replaced.push({ target, backup })
      await rename(join(stage, outputSkill), target)
    }
    await afterPublish?.()
  }
  catch (error) {
    try {
      for (const { target, backup } of replaced.reverse()) {
        await rm(target, { recursive: true, force: true })
        if (backup) await rename(backup, target)
      }
    }
    catch (restoreError) {
      throw new Error(`${error}; restore failed: ${restoreError}. Inspect backups in ${stage}.`, { cause: restoreError })
    }
    await rm(stage, { recursive: true, force: true })
    throw error
  }
  await rm(stage, { recursive: true, force: true }).catch(error => console.warn(`Published; remove temporary backups at ${stage}: ${error}`))
}

export async function syncVendorSkills({
  root = repoRoot(), vendors = defaultVendors, afterPublish,
  resolveGitSha = path => execFileText('git', ['-C', path, 'rev-parse', 'HEAD'], root),
}: SyncVendorSkillsOptions = {}): Promise<SyncResult[]> {
  assertVendorMappings(vendors)
  const results: SyncResult[] = []
  for (const [name, vendor] of Object.entries(vendors)) {
    const checkout = join(root, 'vendor', name)
    const available = await pathExists(join(checkout, vendor.skillsDir ?? 'skills'))
    const bundles: VendorBundle[] = []
    const pending: SyncResult[] = []
    for (const [sourceSkill, outputSkill] of Object.entries(vendor.skills)) {
      const result = { vendor: name, sourceSkill, outputSkill }
      if (!available) {
        pending.push({ ...result, status: 'missing-vendor' })
        continue
      }
      try {
        bundles.push(await vendorBundle(root, name, vendor, sourceSkill))
        pending.push({ ...result, status: 'synced' })
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        pending.push({ ...result, status: 'missing-skill', reason: String(error) })
      }
    }
    if (pending.some(result => result.status !== 'synced')) {
      for (const result of pending) {
        if (result.status === 'synced') result.status = 'skipped'
      }
    }
    else {
      const sha = await resolveGitSha(checkout)
      if (!sha) throw new Error(`Cannot determine Git SHA for ${checkout}`)
      await publish(root, bundles, sha, afterPublish)
    }
    results.push(...pending)
  }
  return results
}
