import { createHash } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { assertOwnedDirectory } from '../lib/utils.ts'

export const reportFormat = 1
export const hash = (text: string) => createHash('sha256').update(text).digest('hex')
export const isDigest = (id: string) => /^[0-9a-f]{64}$/.test(id)

export async function evaluationDirectory(root: string) {
  const dir = join(root, 'local/evaluations')
  await assertOwnedDirectory(join(root, 'local'))
  await assertOwnedDirectory(dir)
  return dir
}

export async function readSnapshot(dir: string, id: string): Promise<Record<string, string>> {
  if (!isDigest(id)) throw new Error('Expected a full evaluation snapshot digest')
  const file = join(dir, `${id}.json`)
  if (!(await lstat(file)).isFile()) throw new Error('Expected regular snapshot file')
  const text = await readFile(file, 'utf8')
  if (hash(text) !== id) throw new Error('Changed evaluation snapshot; refusing to use it')
  const files = JSON.parse(text)
  if (!files || typeof files !== 'object' || Array.isArray(files) || !Object.keys(files).some(path => path.endsWith('.md'))
    || Object.values(files).some(value => typeof value !== 'string')) throw new Error('Invalid evaluation snapshot')
  return files
}

export function resultFile(name: string, trial: number, side: 'base' | 'candidate') {
  return `${name.replaceAll(':', '-')}-${trial}-${side}.json`
}
