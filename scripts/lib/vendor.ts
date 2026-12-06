import { cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { basename, join, posix, relative } from 'node:path'

import { vendors as defaultVendors } from './config.ts'
import type { VendorSkillMeta } from './metaTypes.ts'
import { GENERATED_SKILLS_DIR, SKILL_FILE } from './skillRendering.ts'
import { execFileText, pathExists, repoRoot } from './utils.ts'

export type { VendorSkillMeta }

export type SyncStatus = 'missing-skill' | 'missing-vendor' | 'synced'

export interface SyncResult {
  vendor: string
  sourceSkill: string
  outputSkill: string
  status: SyncStatus
}

export interface SyncVendorSkillsOptions {
  date?: string
  resolveGitSha?: (path: string) => Promise<string | null>
  root?: string
  vendors?: Record<string, VendorSkillMeta>
}

const LICENSE_NAMES = [
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
  'license',
  'license.md',
  'license.txt',
] as const

async function defaultResolveGitSha(path: string): Promise<string | null> {
  try {
    return await execFileText('git', ['-C', path, 'rev-parse', 'HEAD'], repoRoot())
  }
  catch {
    return null
  }
}

async function copyLicense(vendorPath: string, outputPath: string): Promise<void> {
  for (const licenseName of LICENSE_NAMES) {
    const licensePath = join(vendorPath, licenseName)
    if (!await pathExists(licensePath))
      continue

    await cp(licensePath, join(outputPath, 'LICENSE.md'))
    return
  }
}

function syncInfo({
  date,
  repository,
  sha,
  source,
}: {
  date: string
  repository: string
  sha: string | null
  source: string
}): string {
  return `# Sync Info

- **Source:** \`${source}\`
- **Repository:** ${repository}
- **Git SHA:** \`${sha ?? 'unknown'}\`
- **Synced:** ${date}
`
}

function assertUniqueOutputSkills(vendors: Record<string, VendorSkillMeta>): void {
  const outputs = new Map<string, string>()

  for (const [vendorName, vendor] of Object.entries(vendors)) {
    for (const [sourceSkill, outputSkill] of Object.entries(vendor.skills)) {
      const source = `${vendorName}/${sourceSkill}`
      const existing = outputs.get(outputSkill)
      if (existing)
        throw new Error(`Duplicate output skill mapping: ${outputSkill} (${existing}, ${source})`)

      outputs.set(outputSkill, source)
    }
  }
}

function rootSkillFiles(vendorPath: string, sourcePath: string, vendor: VendorSkillMeta): readonly string[] | undefined {
  if (relative(vendorPath, sourcePath) !== '')
    return undefined

  const files = vendor.rootSkillFiles
  if (!files?.includes(SKILL_FILE) || files.some(file => basename(file) !== file || ['', '.', '..', '.git'].includes(file)))
    throw new Error(`rootSkillFiles for ${vendorPath} must include ${SKILL_FILE} and name individual top-level package entries.`)
  return files
}

export async function syncVendorSkills({
  date = new Date().toISOString().slice(0, 10),
  resolveGitSha = defaultResolveGitSha,
  root = repoRoot(),
  vendors = defaultVendors,
}: SyncVendorSkillsOptions = {}): Promise<SyncResult[]> {
  assertUniqueOutputSkills(vendors)

  const results: SyncResult[] = []

  for (const [vendorName, vendor] of Object.entries(vendors)) {
    const vendorPath = join(root, 'vendor', vendorName)
    const skillsDir = vendor.skillsDir ?? 'skills'
    const vendorSkillsPath = join(vendorPath, skillsDir)
    const hasVendorSkills = await pathExists(vendorSkillsPath)
    const sha = hasVendorSkills ? await resolveGitSha(vendorPath) : null

    for (const [sourceSkill, outputSkill] of Object.entries(vendor.skills)) {
      const resultBase = {
        vendor: vendorName,
        sourceSkill,
        outputSkill,
      }

      if (!hasVendorSkills) {
        results.push({ ...resultBase, status: 'missing-vendor' })
        continue
      }

      const sourcePath = join(vendorSkillsPath, sourceSkill)
      const files = rootSkillFiles(vendorPath, sourcePath, vendor)
      const requiredFiles = files ?? [SKILL_FILE]
      const available = await Promise.all(requiredFiles.map(file => pathExists(join(sourcePath, file))))
      if (available.includes(false)) {
        results.push({ ...resultBase, status: 'missing-skill' })
        continue
      }

      const outputPath = join(root, GENERATED_SKILLS_DIR, outputSkill)
      await rm(outputPath, { recursive: true, force: true })
      await mkdir(outputPath, { recursive: true })
      for (const file of files ?? ['.'])
        await cp(join(sourcePath, file), join(outputPath, file), { recursive: true })
      await copyLicense(vendorPath, outputPath)
      const noticePath = join(vendorPath, 'NOTICE.md')
      if (await pathExists(noticePath))
        await cp(noticePath, join(outputPath, 'NOTICE.md'), { force: false })
      await writeFile(join(outputPath, 'SYNC.md'), syncInfo({
        date,
        repository: vendor.source,
        sha,
        source: posix.join('vendor', vendorName, skillsDir, sourceSkill),
      }))

      results.push({ ...resultBase, status: 'synced' })
    }
  }

  return results
}
