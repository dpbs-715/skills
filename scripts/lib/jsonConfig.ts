import { mkdir, readFile, realpath } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeAtomic, type BeforePublish } from './atomicFiles.ts'
import { identity, type Installation, type InstalledJson, type LiveState } from './installRecords.ts'
import type { LinkResult } from './symlink.ts'
import { pathExists } from './utils.ts'

export type PermissionMode = 'add' | 'replace'

interface JsonArrayConfigOptions {
  file: string
  installation?: Installation
  property: string | readonly [string, ...string[]]
  values: readonly string[]
  permissions?: PermissionMode
}

interface JsonObjectConfigOptions {
  installation?: Installation
  entries: readonly { key: string, value: string }[]
  file: string
  path: readonly string[]
  permissions?: PermissionMode
}

type JsonObject = Record<string, unknown>

function assertJsonObject(parsed: unknown, file: string): asserts parsed is JsonObject {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new Error(`Expected JSON object in config file: ${file}`)
}

async function readJsonObject(file: string) {
  const exists = await pathExists(file)
  const target = exists ? await realpath(file) : file
  const original = exists ? await readFile(target, 'utf8') : null
  const config: unknown = original?.trim() ? JSON.parse(original) : {}
  assertJsonObject(config, file)
  return { target, original, config }
}

function ensureNestedObject(config: JsonObject, path: readonly string[], file: string) {
  let current = config
  let createdFrom: number | undefined
  for (const [index, property] of path.entries()) {
    if (!Object.hasOwn(current, property)) {
      createdFrom ??= index
      Object.defineProperty(current, property, { value: {}, enumerable: true, writable: true, configurable: true })
    }
    const child = current[property]
    assertJsonObject(child, file)
    current = child
  }
  return { current, createdFrom }
}

function isPermission(path: readonly string[]): boolean {
  return path.some(segment => /permission/i.test(segment))
}

async function saveJson({ target, original, config }: Awaited<ReturnType<typeof readJsonObject>>, beforePublish?: BeforePublish) {
  await mkdir(dirname(target), { recursive: true })
  await writeAtomic(target, `${JSON.stringify(config, null, 2)}\n`, original, beforePublish)
}

/** Carry forward only the shared ancestors this checkout created, not pre-existing siblings. */
function rememberContainers(changes: InstalledJson[], installation: Installation) {
  for (const change of changes) {
    // Only inherit a contiguous run of created containers. A shared parent
    // does not imply ownership of an array the user later added under it.
    const existingDepth = change.createdFrom ?? change.path.length - (change.kind === 'json-object' ? 1 : 0)
    const existing = change.path.slice(0, existingDepth)
    for (const item of installation.installed.values()) {
      if ((item.kind !== 'json-object' && item.kind !== 'json-array') || item.file !== change.file || item.createdFrom === undefined) continue
      const containers = item.kind === 'json-array' ? item.path : item.path.slice(0, -1)
      if (item.createdFrom >= existingDepth || !existing.every((part, i) => containers[i] === part)) continue
      if ((item.kind === 'json-array' && existingDepth === containers.length) !== (change.kind === 'json-array' && existingDepth === change.path.length)) continue
      change.createdFrom = Math.min(change.createdFrom ?? existingDepth, item.createdFrom)
    }
  }
}

async function installChanges(document: Awaited<ReturnType<typeof readJsonObject>>, changes: InstalledJson[], installation?: Installation) {
  if (!installation) return saveJson(document)
  rememberContainers(changes, installation)
  await installation.apply(changes, beforePublish => saveJson(document, beforePublish))
}

export async function inspectJson(item: InstalledJson, restore = false): Promise<LiveState> {
  const document = await readJsonObject(item.file)
  const parents: JsonObject[] = [document.config]
  const key = item.path.at(-1)!
  let parent = document.config
  for (const part of item.path.slice(0, -1)) {
    if (!Object.hasOwn(parent, part)) return 'missing'
    const child = parent[part]
    if (!child || typeof child !== 'object' || Array.isArray(child)) return 'modified'
    parent = child as JsonObject
    parents.push(parent)
  }
  if (!Object.hasOwn(parent, key)) return 'missing'
  const current = parent[key]
  if (item.kind === 'json-array') {
    if (!Array.isArray(current)) return 'modified'
    const index = current.indexOf(item.value)
    if (index < 0) return 'missing'
    if (index !== current.lastIndexOf(item.value)) return 'modified'
    if (!restore) return 'present'
    current.splice(index, 1)
    if (!current.length && item.createdFrom !== undefined) delete parent[key]
  }
  else {
    if (current !== item.value) return current === item.previous ? 'restored' : 'modified'
    if (!restore) return 'present'
    if (item.previous === undefined) delete parent[key]
    else parent[key] = item.previous
  }
  if (item.createdFrom !== undefined) {
    for (let i = parents.length - 1; i > item.createdFrom && Object.keys(parents[i]).length === 0; i--)
      delete parents[i - 1][item.path[i - 1]]
  }
  await saveJson(document)
  return 'restored'
}

export async function ensureJsonArrayEntries({
  file, property, values, permissions, installation,
}: JsonArrayConfigOptions): Promise<LinkResult[]> {
  const document = await readJsonObject(file)
  const path = typeof property === 'string' ? [property] : property
  const { current: parent, createdFrom } = ensureNestedObject(document.config, path.slice(0, -1), file)
  const key = path[path.length - 1]
  const name = path.join('.')
  const entries = Object.hasOwn(parent, key) ? parent[key] : []
  if (!Array.isArray(entries) || entries.some(entry => typeof entry !== 'string'))
    throw new Error(`Expected ${name} to be a string array in config file: ${file}`)
  const missing = [...new Set(values)].filter(value => !entries.includes(value))
  if (!missing.length) return [{ name, target: file, status: 'exists' }]
  if (isPermission(path) && !permissions)
    return missing.map(value => ({ name: `${name}: ${value}`, target: file, status: 'permission-required' }))
  const changes = missing.map((value): InstalledJson => ({ kind: 'json-array', file, path: [...path], value,
    createdFrom: createdFrom ?? (Object.hasOwn(parent, key) ? undefined : path.length - 1) }))
  if (changes.some(item => installation?.installed.has(identity(item)))) return [{ name, target: file, status: 'conflict' }]
  Object.defineProperty(parent, key, { value: [...entries, ...missing], enumerable: true })
  await installChanges(document, changes, installation)
  return [{ name, target: file, status: 'updated' }]
}

export async function ensureJsonObjectEntries({
  entries, file, path, permissions, installation,
}: JsonObjectConfigOptions): Promise<LinkResult[]> {
  if (!path.length) throw new Error(`Expected non-empty JSON object path for config file: ${file}`)
  const document = await readJsonObject(file)
  const { current: target, createdFrom } = ensureNestedObject(document.config, path, file)
  const name = path.join('.')
  const results: LinkResult[] = []
  const permission = isPermission(path)
  const changes: InstalledJson[] = []
  for (const { key, value } of entries) {
    const previous = Object.hasOwn(target, key) ? target[key] : undefined
    const item: InstalledJson = { kind: 'json-object', file, path: [...path, key], value }
    const saved = installation?.installed.get(identity(item))
    if (saved?.kind === 'json-object' && saved.value !== previous) {
      results.push({ name: `${name}.${key}`, target: file, status: 'conflict' })
      continue
    }
    if (previous === value) continue
    if (previous !== undefined && (!permission || permissions !== 'replace' || typeof previous !== 'string')) {
      results.push({ name: `${name}.${key} (kept existing value; requested ${value})`, target: file, status: 'conflict' })
      continue
    }
    if (permission && !permissions) {
      results.push({ name: `${name}.${key}: ${value}`, target: file, status: 'permission-required' })
      continue
    }
    Object.defineProperty(target, key, { value, enumerable: true, configurable: true })
    changes.push(saved?.kind === 'json-object' ? { ...saved, value } : { ...item, previous: previous as string | undefined, createdFrom })
  }
  if (changes.length) await installChanges(document, changes, installation)
  if (changes.length || !results.length) results.push({ name, target: file, status: changes.length ? 'updated' : 'exists' })
  return results
}
