import { stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

import { readAgentManifests } from './agentManifests.ts'
import { legacyOverrides, type LegacyMeta } from './legacyMeta.ts'
import type { LocalMeta, SharedMeta, SkillsConfig } from './metaTypes.ts'
import { buildConfig } from './skillRegistry.ts'
import { pathExists, repoRoot } from './utils.ts'

export async function readMeta(path: string) {
  const url = pathToFileURL(path)
  url.searchParams.set('version', String((await stat(path, { bigint: true })).mtimeNs))
  return import(url.href)
}

export function localFile(local: LocalMeta): string {
  return `// Machine-specific overrides only. See docs/upgrading-local-meta.md.\nimport type { LocalMeta } from './scripts/lib/metaTypes.ts'\n\nexport default ${JSON.stringify(local, null, 2)} satisfies LocalMeta\n`
}

export async function loadConfig(root = repoRoot(), defaultsOnly = false): Promise<SkillsConfig> {
  const shared: SharedMeta = await readMeta(join(root, 'meta.template.ts'))
  const path = join(root, 'meta.ts')
  const module = !defaultsOnly && await pathExists(path) ? await readMeta(path) : undefined
  // Older checkouts expose complete named exports rather than a target factory.
  if (!shared.createLinkTargets) return module ?? shared
  const manifests = await readAgentManifests(root)
  let local: LocalMeta = {}
  if (module) {
    if ('default' in module) {
      if (!module.default || typeof module.default !== 'object' || Array.isArray(module.default))
        throw new Error('meta.ts must export a LocalMeta object as default.')
      local = module.default
    }
    else if (module.localSkillSources && module.vendors && module.installableSkills && module.linkTargets) {
      local = legacyOverrides(module as LegacyMeta, shared, manifests)
    }
    else throw new Error('Unrecognized meta.ts; expected a default LocalMeta object or the full legacy configuration.')
  }
  return buildConfig(shared, local, manifests)
}

/** Exclusive creation also preserves a concurrent initializer's file. */
export async function initConfig(root = repoRoot()): Promise<'created' | 'exists'> {
  try {
    await writeFile(join(root, 'meta.ts'), localFile({}), { flag: 'wx', mode: 0o600 })
    return 'created'
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return 'exists'
    throw error
  }
}
