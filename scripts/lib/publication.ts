import { lstat, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { withFileLock } from './atomicFiles.ts'
import { assertOwnedDirectory, pathExists } from './utils.ts'

/** One batch owns only the named directories; other generated packages stay in place. */
export async function publishDirectories<T>(
  generated: string,
  names: readonly string[],
  prepare: (stage: string) => Promise<T>,
  afterPublish?: () => Promise<void>,
): Promise<T> {
  if (new Set(names).size !== names.length || names.some(name => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)))
    throw new Error('Invalid or duplicate publication directory')
  await assertOwnedDirectory(generated)
  await mkdir(generated, { recursive: true })
  return withFileLock(join(generated, '.publish.lock'), async () => {
    const stage = await mkdtemp(join(generated, '.sync-'))
    const replaced: { target: string, backup?: string }[] = []
    let retain = false
    try {
      const result = await prepare(stage)
      for (const name of names) {
        const target = join(generated, name)
        const backup = await pathExists(target) ? join(stage, `.previous-${name}`) : undefined
        if (backup) {
          if (!(await lstat(target)).isDirectory()) throw new Error(`Refusing to replace non-directory: ${target}`)
          await rename(target, backup)
        }
        replaced.push({ target, backup })
        await rename(join(stage, name), target)
      }
      await afterPublish?.()
      return result
    }
    catch (error) {
      const failures = []
      for (const { target, backup } of replaced.reverse()) {
        try {
          await rm(target, { recursive: true, force: true })
          if (backup) await rename(backup, target)
        }
        catch (restoreError) { failures.push(restoreError) }
      }
      if (failures.length) {
        retain = true
        throw new Error(`${error}; restore failed: ${failures.join('; ')}. Inspect backups in ${stage}.`, { cause: error })
      }
      throw error
    }
    finally {
      if (!retain) await rm(stage, { recursive: true, force: true }).catch(error => console.warn(`Remove temporary files at ${stage}: ${error}`))
    }
  })
}
