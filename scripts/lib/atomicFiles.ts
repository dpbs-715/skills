import { randomUUID } from 'node:crypto'
import { link, lstat, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathExists } from './utils.ts'

const LOCK_TIMEOUT_MS = 30_000
const LOCK_RETRY_MS = 20

/** Serialize cooperating writers. A timeout is not proof the owner died. */
export async function withFileLock<T>(file: string, operation: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + LOCK_TIMEOUT_MS
  let lock
  while (!lock) {
    try { lock = await open(file, 'wx', 0o600) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${file}; check for active writers before removing a stale lock.`, { cause: error })
      await delay(LOCK_RETRY_MS)
    }
  }
  try { return await operation() }
  finally {
    await lock.close()
    await rm(file, { force: true })
  }
}

export type BeforePublish = (temporary: string) => Promise<void>

/** Publish complete bytes in the same directory. null requires a new file. */
export async function writeAtomic(file: string, text: string, expected: string | null, beforePublish?: BeforePublish): Promise<void> {
  const previous = await pathExists(file) ? await lstat(file) : undefined
  if (previous && !previous.isFile()) throw new Error(`Refusing to replace non-file: ${file}`)
  if (!previous && expected !== null) throw new Error(`File disappeared: ${file}`)
  const temporary = join(dirname(file), `.${randomUUID()}.tmp`)
  try {
    await writeFile(temporary, text, { flag: 'wx', mode: previous ? previous.mode & 0o777 : 0o600 })
    await beforePublish?.(temporary)
    if (expected === null) await link(temporary, file)
    else {
      if (!(await readFile(file)).equals(Buffer.from(expected)))
        throw new Error(`File changed; reload before retrying: ${file}`)
      await rename(temporary, file)
    }
  }
  finally { await rm(temporary, { force: true }) }
}
