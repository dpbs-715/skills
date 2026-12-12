import process from 'node:process'

import { vendors as defaultVendors } from '../lib/config.ts'
import { createGitRunner, getProjects, type RunGit } from '../lib/git.ts'
import type { VendorSkillMeta } from '../lib/metaTypes.ts'
import { repoRoot } from '../lib/utils.ts'
import { syncVendorSkills } from '../lib/vendor.ts'
import { assertVendorMappings } from '../lib/skillRegistry.ts'
import { checkPackageCheckout, prepareRevision } from '../lib/vendorRevision.ts'

type Mode = 'sync' | 'update'
interface SyncOptions {
  root?: string
  runGit?: RunGit
  vendors?: Record<string, VendorSkillMeta>
  mode?: Mode
  vendor?: string
}

export async function syncSubmodules({
  root = repoRoot(), mode = 'sync', runGit = createGitRunner(root, { offline: mode === 'sync' }), vendors = defaultVendors, vendor,
}: SyncOptions = {}) {
  if (vendor !== undefined && !Object.hasOwn(vendors, vendor))
    throw new Error(`Unknown vendor: ${vendor}. Configured: ${Object.keys(vendors).join(', ')}`)
  assertVendorMappings(vendors)
  const results: { name: string, status: 'synced' | 'failed', message: string }[] = []
  for (const { name, path } of getProjects({ vendors })) {
    if (vendor !== undefined && name !== vendor) continue
    let revision: Awaited<ReturnType<typeof prepareRevision>> | undefined
    try {
      revision = await prepareRevision(root, path, runGit, mode)
      const { before, after, save } = revision
      await checkPackageCheckout(path, vendors[name], runGit)
      const skills = await syncVendorSkills({
        root, vendors: { [name]: vendors[name] }, resolveGitSha: async () => after, afterPublish: save,
      })
      const missing = skills.filter(skill => skill.status.startsWith('missing'))
      if (missing.length)
        throw new Error(missing.map(skill => `${skill.status}: ${skill.reason ?? path}; check the configured package and required files.`).join('; '))
      results.push({ name, status: 'synced', message: `${before} -> ${after}${save ? ' (gitlink staged)' : ''}: ${skills.map(skill => skill.outputSkill).join(', ')}` })
    }
    catch (error) {
      let message = error instanceof Error ? error.message : String(error)
      if (revision?.restore) {
        try {
          await revision.restore()
          message += `; restored ${revision.before}`
        }
        catch (restoreError) {
          message += `; could not restore ${revision.before}: ${restoreError}`
        }
      }
      results.push({ name, status: 'failed', message })
    }
  }
  return results
}

export async function run(args: string[] = [], mode: Mode = 'sync'): Promise<void> {
  if (args.length && (args.length !== 2 || args[0] !== '--vendor' || !args[1] || args[1].startsWith('-')))
    throw new Error(`Usage: pnpm skills ${mode} [--vendor <name>]`)
  const results = await syncSubmodules({ mode, vendor: args[1] })
  if (!results.length) console.log('No vendor skills configured.')
  for (const result of results)
    console.log(`${result.status}: ${result.name}: ${result.message}`)
  if (results.some(result => result.status === 'failed')) process.exitCode = 1
}
