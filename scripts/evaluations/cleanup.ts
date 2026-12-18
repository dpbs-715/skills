import { lstat, readFile, readdir, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { withFileLock } from '../lib/atomicFiles.ts'
import { pathExists, repoRoot } from '../lib/utils.ts'
import { evaluationDirectory, isDigest, readSnapshot, reportFormat, resultFile } from './storage.ts'

export const retentionDays = 30
const retentionMs = retentionDays * 24 * 60 * 60 * 1000

// summary.json is published last. Only remove complete pairs named by that
// summary, never an entire directory on the strength of its name or age.
async function expiredFiles(path: string, cutoff: number) {
  const summary = join(path, 'summary.json')
  if (!await pathExists(summary)) return
  const info = await lstat(summary)
  if (!info.isFile() || info.mtimeMs >= cutoff) return
  const raw = await readFile(summary, 'utf8')
  let report
  try { report = JSON.parse(raw) }
  catch { return }
  if (!Array.isArray(report?.summary) || !report.summary.length || typeof report.model !== 'string'
    || typeof report.sha !== 'string' || (report.format !== undefined && report.format !== reportFormat)) return
  const expected = new Set(['summary.json'])
  if (report.format === reportFormat) expected.add('blind.json')
  for (const row of report.summary) {
    if (typeof row?.name !== 'string' || !/^[a-z0-9:-]+$/.test(row.name) || !Number.isSafeInteger(row.trial) || row.trial < 1
      || !['base', 'candidate'].includes(row.side) || !['pass', 'fail', 'manual'].includes(row.verdict)) return
    const name = resultFile(row.name, row.trial, row.side)
    if (expected.has(name)) return
    expected.add(name)
  }
  for (const { name, trial, side } of report.summary) {
    if (!expected.has(resultFile(name, trial, side === 'base' ? 'candidate' : 'base'))) return
  }
  const files = await readdir(path)
  if (files.length !== expected.size || files.some(name => !expected.has(name))) return
  for (const file of files) {
    const stat = await lstat(join(path, file))
    if (!stat.isFile() || stat.mtimeMs >= cutoff) return
  }
  return files
}

export async function cleanupEvaluations(root: string, { yes = false, snapshot, now = Date.now() }: {
  yes?: boolean, snapshot?: string, now?: number
} = {}) {
  const dir = await evaluationDirectory(root)
  if (!await pathExists(dir)) return []
  async function clean() {
    if (snapshot !== undefined) {
      await readSnapshot(dir, snapshot)
      const file = `${snapshot}.json`
      if (yes) await unlink(join(dir, file))
      return [file]
    }
    const results: string[] = []
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !/^comparison-[a-zA-Z0-9]{6}$/.test(entry.name)) continue
      const path = join(dir, entry.name)
      const files = await expiredFiles(path, now - retentionMs)
      if (!files) continue
      if (yes) {
        for (const file of files) await unlink(join(path, file))
        await rmdir(path)
      }
      results.push(entry.name)
    }
    return results
  }
  return yes ? withFileLock(join(dir, '.cleanup.lock'), clean) : clean()
}

export function cleanupOptions(args: string[]) {
  const rest = [...args]
  const yes = rest.includes('--yes')
  if (yes) rest.splice(rest.indexOf('--yes'), 1)
  if (!rest.length) return { yes }
  if (rest.length === 2 && rest[0] === '--snapshot' && isDigest(rest[1])) return { yes, snapshot: rest[1] }
  throw new Error('Usage: pnpm eval:cleanup [--snapshot <full digest>] [--yes]')
}

if (import.meta.main) {
  const options = cleanupOptions(process.argv.slice(2))
  const names = await cleanupEvaluations(repoRoot(), options)
  if (!names.length) console.log(`No completed comparisons older than ${retentionDays} days to clean.`)
  for (const name of names) console.log(`${options.yes ? 'removed' : 'would remove'}: local/evaluations/${name}`)
  if (!options.yes && names.length) console.log('Repeat with --yes to remove.')
}
