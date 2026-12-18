import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { text } from 'node:stream/consumers'
import { withFileLock, writeAtomic } from '../lib/atomicFiles.ts'
import { readKnowledgeText } from '../lib/knowledge.ts'
import { privateDirectory, regularFileExists } from '../lib/privateFiles.ts'
import { pathExists, repoRoot } from '../lib/utils.ts'

const retention = 30 * 24 * 60 * 60 * 1000
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/
interface Release {
  id: string
  at: string
  services: string[]
  version: string
  status: 'current' | 'superseded' | 'pending' | 'failed' | 'unknown' | 'rolled-back'
  rollback: string[]
  pendingCleanup: string[]
  audit: boolean
  details?: Record<string, unknown>
}

function parseRecord(line: string): Release {
  let row
  try { row = JSON.parse(line) }
  catch { throw new Error('Invalid release JSON; no changes made') }
  const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0
  const strings = (items: unknown) => Array.isArray(items) && items.every(text)
  if (!row || typeof row.id !== 'string' || !identifier.test(row.id) || !text(row.at)
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(row.at) || !Number.isFinite(Date.parse(row.at))
    || !strings(row.services) || !row.services.length || !text(row.version)
    || !['current', 'superseded', 'pending', 'failed', 'unknown', 'rolled-back'].includes(row.status)
    || !strings(row.rollback) || !strings(row.pendingCleanup) || typeof row.audit !== 'boolean'
    || Object.keys(row).some(key => !['id', 'at', 'version', 'services', 'status', 'rollback', 'pendingCleanup', 'audit', 'details'].includes(key))
    || (row.details !== undefined && (!row.details || typeof row.details !== 'object' || Array.isArray(row.details))))
    throw new Error('Invalid release fields; see server-ops inventory reference. No changes made.')
  return row
}

export async function releases(alias: string, { root = repoRoot(), input, cleanup = false, yes = false, now = Date.now() }: {
  root?: string, input?: string, cleanup?: boolean, yes?: boolean, now?: number
} = {}) {
  if (!identifier.test(alias)) throw new Error('Invalid SSH alias')
  const update = input === undefined ? undefined : parseRecord(input)
  const writes = !!update || (cleanup && yes)
  const dir = await privateDirectory(root, ['local', 'server-ops', 'releases'], !!update)
  const file = join(dir, `${alias}.jsonl`)
  async function processRows() {
    const original = await regularFileExists(file) ? await readKnowledgeText(file) : null
    const rows = new Map<string, Release>()
    for (const line of original?.split(/\r?\n/) ?? []) {
      if (!line.trim()) continue
      const row = parseRecord(line)
      if (rows.has(row.id)) throw new Error('Duplicate release ID; no changes made')
      rows.set(row.id, row)
    }
    if (update) {
      const existing = rows.get(update.id)
      if (existing && (existing.at !== update.at || existing.version !== update.version
        || JSON.stringify(existing.services) !== JSON.stringify(update.services)))
        throw new Error('Release ID already belongs to a different release')
      rows.set(update.id, { ...existing, ...update })
    }
    const expired: string[] = []
    if (cleanup || update) {
      for (const row of rows.values()) {
        if (row.status !== 'superseded' || row.audit || row.rollback.length || row.pendingCleanup.length
          || Date.parse(row.at) >= now - retention) continue
        expired.push(row.id)
        rows.delete(row.id)
      }
    }
    if (writes && (update || expired.length)) {
      const next = [...rows.values()].map(row => `${JSON.stringify(row)}\n`).join('')
      if (next !== original) await writeAtomic(file, next, original)
    }
    return { rows: [...rows.values()], expired }
  }
  if (writes && await pathExists(dir)) return withFileLock(`${file}.lock`, processRows)
  return processRows()
}

export async function run([command, alias, ...args]: string[]) {
  if (!alias || !identifier.test(alias)) throw new Error('Expected an SSH alias')
  if (command === 'list' && !args.length) {
    console.log(JSON.stringify((await releases(alias)).rows, null, 2))
    return
  }
  if (command === 'cleanup' && (!args.length || (args.length === 1 && args[0] === '--yes'))) {
    const { expired } = await releases(alias, { cleanup: true, yes: !!args.length })
    console.log(JSON.stringify({ [args.length ? 'removed' : 'wouldRemove']: expired }))
    return
  }
  if (command === 'save' && args.length === 2 && args[0] === '--input') {
    const input = args[1] === '-' ? await text(process.stdin) : await readFile(args[1], 'utf8')
    const { expired } = await releases(alias, { input })
    console.log(JSON.stringify({ alias, removed: expired }))
    return
  }
  throw new Error('Usage: release list <alias> | save <alias> --input <file|-> | cleanup <alias> [--yes]')
}
