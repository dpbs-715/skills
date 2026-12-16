import { createHash } from 'node:crypto'
import { lstat, mkdir, readdir, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { withFileLock, writeAtomic, type BeforePublish } from './atomicFiles.ts'
import { homePath } from './symlink.ts'
import { assertOwnedDirectory, pathExists } from './utils.ts'

export interface InstalledLink { kind: 'link', file: string, source: string }
export interface InstalledSection { kind: 'markdown-section', file: string, section: string, digest: string }
export interface InstalledJson {
  kind: 'json-array' | 'json-object'
  file: string
  /** Includes the individual key for object entries. */
  path: string[]
  value: string
  previous?: string
  /** First absent path component before installation; never prune pre-existing containers. */
  createdFrom?: number
}
export type Installed = InstalledLink | InstalledSection | InstalledJson
export type LiveState = 'present' | 'missing' | 'modified' | 'restored'

export function identity(item: Installed): string {
  if (item.kind === 'link') return JSON.stringify([item.kind, item.file])
  if (item.kind === 'markdown-section') return JSON.stringify([item.kind, item.file, item.section])
  return JSON.stringify([item.kind, item.file, item.path, item.kind === 'json-array' ? item.value : null])
}

export function digest(text: string) {
  return createHash('sha256').update(text).digest('hex')
}

interface Receipt {
  version: 1
  root: string
  home: string
  scope: string
  installed: Installed[]
  pending: Installed[]
  pendingFileId?: string
}

/** rename and hard-link publication preserve the staged file's identity. A matching value alone is not proof of a write. */
async function fileId(path: string) {
  const { dev, ino, birthtimeNs } = await lstat(path, { bigint: true })
  return `${dev}:${ino}:${birthtimeNs}`
}

function valid(item: Installed, root: string): boolean {
  if (!item || typeof item.file !== 'string' || !isAbsolute(item.file) || resolve(item.file) !== item.file) return false
  if (item.kind === 'link') return typeof item.source === 'string' && resolve(item.source).startsWith(join(root, 'generated') + sep)
  if (item.kind === 'markdown-section') return /^[a-z][a-z0-9-]*$/.test(item.section) && /^[a-f0-9]{64}$/.test(item.digest)
  return (item.kind === 'json-array' || item.kind === 'json-object') && typeof item.value === 'string'
    && Array.isArray(item.path) && item.path.length > 0 && item.path.every(key => typeof key === 'string')
    && (item.previous === undefined || typeof item.previous === 'string')
    && (item.createdFrom === undefined || (Number.isInteger(item.createdFrom) && item.createdFrom >= 0 && item.createdFrom < item.path.length))
}

function prefix(root: string) {
  return digest(JSON.stringify([resolve(root), resolve(homePath('~'))]))
}

export async function readReceipt(root: string, scope = 'configured') {
  root = resolve(root)
  const home = resolve(homePath('~'))
  const directory = join(root, 'local/installations')
  const file = join(directory, `${prefix(root)}-${digest(scope)}.json`)
  await assertOwnedDirectory(join(root, 'local'))
  await assertOwnedDirectory(directory)
  const empty: Receipt = { version: 1, root, home, scope, installed: [], pending: [] }
  if (!await pathExists(file)) return { file, receipt: empty, original: null }
  if (!(await lstat(file)).isFile()) throw new Error(`Not an installation record: ${file}`)
  const original = await readFile(file, 'utf8')
  const receipt: Receipt = JSON.parse(original)
  if (receipt?.version !== 1 || receipt.root !== root || receipt.home !== home || receipt.scope !== scope
    || ![receipt.installed, receipt.pending].every(items => Array.isArray(items) && items.every(item => valid(item, root))))
    throw new Error(`Invalid installation record: ${file}`)
  return { file, receipt, original }
}

export async function explicitReceipts(root: string) {
  const directory = join(root, 'local/installations')
  await assertOwnedDirectory(join(root, 'local'))
  await assertOwnedDirectory(directory)
  if (!await pathExists(directory)) return []
  const receipts: Receipt[] = []
  const key = prefix(root)
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.name.startsWith(`${key}-`) || !entry.name.endsWith('.json') || entry.name === `${key}-${digest('configured')}.json`) continue
    if (!entry.isFile()) throw new Error(`Not an installation record: ${entry.name}`)
    const { scope } = JSON.parse(await readFile(join(directory, entry.name), 'utf8'))
    if (typeof scope !== 'string' || !isAbsolute(scope) || `${key}-${digest(scope)}.json` !== entry.name)
      throw new Error(`Invalid explicit installation record: ${entry.name}`)
    const { receipt } = await readReceipt(root, scope)
    if (receipt.pending.length || receipt.installed.length) receipts.push(receipt)
  }
  return receipts
}

export function linkDirectories(receipt: Receipt) {
  return new Set([...receipt.installed, ...receipt.pending].filter(item => item.kind === 'link').map(item => dirname(item.file)))
}

export interface Installation {
  reserved: Set<string>
  installed: Map<string, Installed>
  apply: (entries: Installed[], write: (beforePublish: BeforePublish) => Promise<void>) => Promise<void>
  adoptSection: (entry: InstalledSection) => Promise<void>
  forget: (entry: Installed) => Promise<void>
}

/** Write intent first. After interruption only adopt effects confirmed against the host. */
export async function withInstallation<T>(root: string, scope: string, inspect: (item: Installed) => Promise<LiveState>, action: (state: Installation) => Promise<T>) {
  const directory = join(root, 'local/installations')
  await assertOwnedDirectory(join(root, 'local'))
  await assertOwnedDirectory(directory)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  return withFileLock(join(directory, 'write.lock'), async () => {
    const record = await readReceipt(root, scope)
    const { file, receipt } = record
    const reserved = scope === 'configured' ? new Set((await explicitReceipts(root)).map(item => item.scope))
      : linkDirectories((await readReceipt(root)).receipt)
    if (reserved.has(scope)) throw new Error(`Directory belongs to configured hosts, not --target: ${scope}`)
    const installed = new Map(receipt.installed.map(item => [identity(item), item]))
    async function save(pending: Installed[] = [], pendingFileId?: string) {
      const text = `${JSON.stringify({ ...receipt, installed: [...installed.values()], pending, pendingFileId }, null, 2)}\n`
      if (text === record.original) return
      await writeAtomic(file, text, record.original)
      record.original = text
    }
    if (receipt.pending.length) {
      for (const item of receipt.pending) {
        if (await inspect(item) !== 'present') continue
        if (item.kind === 'link' || receipt.pendingFileId === await fileId(item.file)) installed.set(identity(item), item)
      }
      await save()
    }
    return action({
      installed, reserved,
      async adoptSection(entry) {
        if (installed.has(identity(entry)) || await inspect(entry) !== 'present')
          throw new Error(`Cannot adopt a changed or recorded section: ${entry.file}#${entry.section}`)
        installed.set(identity(entry), entry)
        await save()
      },
      async apply(entries, write) {
        const changed = entries.filter(item => JSON.stringify(installed.get(identity(item))) !== JSON.stringify(item))
        if (changed.length && changed[0].kind === 'link') await save(changed)
        let stagedId: string | undefined
        await write(async temporary => {
          stagedId = await fileId(temporary)
          if (changed.length) await save(changed, stagedId)
        })
        for (const item of changed) {
          if (await inspect(item) !== 'present' || (item.kind !== 'link' && stagedId !== await fileId(item.file)))
            throw new Error(`Could not verify installation at ${item.file}; inspect skills status before retrying.`)
          installed.set(identity(item), item)
        }
        if (changed.length) await save()
      },
      async forget(item) {
        if (installed.delete(identity(item))) await save()
      },
    })
  })
}
