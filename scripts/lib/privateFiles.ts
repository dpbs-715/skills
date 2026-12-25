import { lstat, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { assertOwnedDirectory, pathExists } from './utils.ts'

/** Check each component before descent, including parents of missing leaves. */
export async function privateDirectory(root: string, parts: string[], create: boolean) {
  let path = root
  for (const part of parts) {
    if (!part || part.startsWith('.') || /[\0/\\:]/.test(part)) throw new Error('Invalid private directory component')
    path = join(path, part)
    await assertOwnedDirectory(path)
    if (create) await mkdir(path, { recursive: true, mode: 0o700 })
  }
  return path
}

export async function regularFileExists(path: string) {
  if (!await pathExists(path)) return false
  const info = await lstat(path)
  if (!info.isFile() || info.nlink !== 1) throw new Error(`Refusing linked or non-regular file: ${path}`)
  return true
}

export function containsCredentials(body: string) {
  return /-----BEGIN [^\n]*PRIVATE KEY-----|:\/\/[^\s/]+:[^\s/]+@|\b(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+|\bBearer\s+\S+/i.test(body)
}
