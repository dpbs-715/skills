import { cp, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

import { vendors as defaultVendors } from './config.ts'
import type { VendorSkillMeta } from './metaTypes.ts'
import { GENERATED_SKILLS_DIR } from './skillRendering.ts'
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

async function copyVendorAttribution(vendorPath: string, outputPath: string): Promise<void> {
  for (const licenseName of LICENSE_NAMES) {
    const licensePath = join(vendorPath, licenseName)
    if (!await pathExists(licensePath))
      continue

    await cp(licensePath, join(outputPath, 'LICENSE.md'))
    break
  }

  const vendorNotice = join(vendorPath, 'NOTICE.md')
  const outputNotice = join(outputPath, 'NOTICE.md')
  if (await pathExists(vendorNotice) && !await pathExists(outputNotice))
    await cp(vendorNotice, outputNotice)
}

function syncInfo({
  date,
  patch,
  repository,
  sha,
  source,
}: {
  date: string
  patch?: string
  repository: string
  sha: string | null
  source: string
}): string {
  return `# Sync Info

- **Source:** \`${source}\`
- **Repository:** ${repository}
- **Git SHA:** \`${sha ?? 'unknown'}\`
- **Synced:** ${date}
${patch ? `- **Local patch:** \`${patch}\`\n` : ''}`
}

async function installVendorBundle({
  root,
  vendorPath,
  sourcePath,
  outputSkill,
  patch,
  provenance,
}: {
  root: string
  vendorPath: string
  sourcePath: string
  outputSkill: string
  patch?: string
  provenance: string
}): Promise<void> {
  const generatedDir = join(root, GENERATED_SKILLS_DIR)
  await mkdir(generatedDir, { recursive: true })
  const stagingDir = await mkdtemp(join(generatedDir, '.vendor-sync-'))
  const stagedPath = join(stagingDir, 'bundle')
  try {
    await cp(sourcePath, stagedPath, { recursive: true })
    if (patch) {
      const patchDirectory = relative(root, stagedPath).split(sep).join('/')
      try {
        await execFileText('git', ['apply', '--no-index', '--directory', patchDirectory, '--', patch], root)
      }
      catch (error) {
        throw new Error(`Could not apply local patch ${patch} to ${outputSkill}; review it against upstream.`, { cause: error })
      }
    }
    await copyVendorAttribution(vendorPath, stagedPath)
    await writeFile(join(stagedPath, 'SYNC.md'), provenance)

    const outputPath = join(generatedDir, outputSkill)
    await rm(outputPath, { recursive: true, force: true })
    await rename(stagedPath, outputPath)
  }
  finally {
    await rm(stagingDir, { recursive: true, force: true })
  }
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
      if (!await pathExists(sourcePath)) {
        results.push({ ...resultBase, status: 'missing-skill' })
        continue
      }

      const patch = vendor.patches?.[sourceSkill]
      await installVendorBundle({
        root,
        vendorPath,
        sourcePath,
        outputSkill,
        patch,
        provenance: syncInfo({
          date,
          patch,
          repository: vendor.source,
          sha,
          source: `vendor/${vendorName}/${skillsDir}/${sourceSkill}`,
        }),
      })

      results.push({ ...resultBase, status: 'synced' })
    }
  }

  return results
}
