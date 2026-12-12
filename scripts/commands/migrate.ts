import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

import { readAgentManifests } from '../lib/agentManifests.ts'
import { localFile, readMeta } from '../lib/configLoader.ts'
import { legacyOverrides, type LegacyMeta } from '../lib/legacyMeta.ts'
import type { SharedMeta } from '../lib/metaTypes.ts'
import { buildConfig, sourceNames } from '../lib/skillRegistry.ts'
import { repoRoot } from '../lib/utils.ts'

interface MigrationOptions {
  root?: string
  base?: string
  write?: boolean
}

export async function migrateConfig({ root = repoRoot(), base, write = false }: MigrationOptions = {}) {
  const file = join(root, 'meta.ts')
  if (!(await lstat(file)).isFile()) throw new Error('Migration requires a regular meta.ts; refusing to replace links.')
  const original = await readFile(file)
  const legacy = await readMeta(file)
  if ('default' in legacy) return { message: 'Already using local overrides. No changes.' }
  const shared: SharedMeta = await readMeta(join(root, 'meta.template.ts'))
  const manifests = await readAgentManifests(root)
  const prior: LegacyMeta | undefined = base ? await readMeta(resolve(root, base)) : undefined
  const overrides = legacyOverrides(legacy, shared, manifests, prior)
  const config = buildConfig(shared, overrides, manifests)
  const serializable = JSON.parse(JSON.stringify(overrides))
  if (!isDeepStrictEqual(config, buildConfig(shared, serializable, manifests)))
    throw new Error('These overrides cannot round-trip as data. Migrate custom logic manually; meta.ts unchanged.')
  const text = localFile(overrides)
  const added = sourceNames(config).filter(name => !sourceNames(legacy).includes(name))
  const message = `Inherited additions: ${added.join(', ') || 'none'}. Review custom logic and omissions${base ? ' against the supplied baseline' : ' (use --base <old-template.ts> to identify fully removed entries)'}.`
  if (!write) return { message: `${message}\nPreview only; pass --write to back up and replace meta.ts.\n${text}` }

  const directory = join(root, 'local', 'meta-backups')
  for (const dir of [join(root, 'local'), directory]) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    if (!(await lstat(dir)).isDirectory()) throw new Error(`Refusing symlinked backup directory: ${dir}`)
  }
  const id = randomUUID()
  const backup = join(directory, `meta-${id}.ts.bak`)
  const candidate = join(directory, `meta-${id}.tmp`)
  await writeFile(backup, original, { flag: 'wx', mode: 0o600 })
  try {
    await writeFile(candidate, text, { flag: 'wx', mode: 0o600 })
    if (!(await lstat(file)).isFile() || !(await readFile(file)).equals(original))
      throw new Error('meta.ts changed during preview; retry after reviewing the new file.')
    await rename(candidate, file)
  }
  catch (error) {
    await rm(candidate, { force: true })
    throw new Error(`Migration aborted. Original backup: ${backup}. ${error}`, { cause: error })
  }
  return { message: `${message}\nMigrated meta.ts. Restore with: cp "${backup}" "${file}"`, backup }
}

export async function run(args: string[]): Promise<void> {
  const options: MigrationOptions = {}
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--write' && !options.write) options.write = true
    else if (args[i] === '--base' && !options.base && args[i + 1] && !args[i + 1].startsWith('-')) options.base = args[++i]
    else throw new Error('Usage: pnpm skills migrate [--base <old-template.ts>] [--write]')
  }
  console.log((await migrateConfig(options)).message)
}
