import { join } from 'node:path'
import { withoutFencedExamples } from '../markdownReferences.ts'
import { regularFileExists } from '../privateFiles.ts'
import { assertOwnedDirectory, listDirectories, pathExists } from '../utils.ts'
import { frameworkName, type Framework } from './config.ts'
import { nativeDirectories, nativeStorage, type Scope } from './workspace.ts'

export const externalPlans = {
  openspec: 'openspec/changes',
  'spec-kit': 'specs',
  superpowers: 'docs/superpowers/plans',
}

export function taskCounts(markdown: string) {
  const checks = [...withoutFencedExamples(markdown).matchAll(/^[ \t]*[-*+][ \t]+\[([ xX])\][ \t]+\S/gm)]
  return checks.length ? { done: checks.filter(match => match[1] !== ' ').length, total: checks.length } : null
}

// Probe known paths only. Never follow a project link into another checkout.
export async function directoryExists(root: string, relative: string) {
  let directory = root
  for (const part of relative.split('/')) {
    directory = join(directory, part)
    if (!await pathExists(directory)) return false
    await assertOwnedDirectory(directory)
  }
  return true
}

async function hasSpecKitFeature(checkout: string) {
  const relative = externalPlans['spec-kit']
  if (!await directoryExists(checkout, relative)) return false
  const base = join(checkout, relative)
  for (const name of await listDirectories(base)) {
    if (/^\d{3,}-./.test(name) && await regularFileExists(join(base, name, 'spec.md'))
      && await regularFileExists(join(base, name, 'plan.md'))) return true
  }
  return false
}

async function hasNativePlan(scope: Scope) {
  const storage = scope.entry.workspace.spec?.storage
  if (storage?.type === 'workspace' && !scope.entry.projects.some(p => p.key === storage.owner && p.available))
    return false
  const { root, parts } = nativeStorage(scope)
  const relative = [...parts, 'changes'].join('/')
  if (!await directoryExists(root, relative)) return false
  const base = join(root, relative)
  for (const name of await listDirectories(base)) {
    if (!name.startsWith('.') && await regularFileExists(join(base, name, 'plan.md'))) return true
  }
  return false
}

async function detect(scope: Scope) {
  const { checkout } = scope
  const found: Framework[] = []
  if (await directoryExists(checkout, 'openspec')
    && (await regularFileExists(join(checkout, 'openspec/config.yaml'))
      || await directoryExists(checkout, 'openspec/specs') || await directoryExists(checkout, externalPlans.openspec)))
    found.push('openspec')
  if (await directoryExists(checkout, '.specify') || await hasSpecKitFeature(checkout)) found.push('spec-kit')
  if (await directoryExists(checkout, externalPlans.superpowers) || await directoryExists(checkout, 'docs/superpowers/specs'))
    found.push('superpowers')
  if (!found.length || await hasNativePlan(scope)) found.push('native')
  return found
}

export async function discoverSpec(scope: Scope | undefined, use?: string) {
  const config = scope?.entry.workspace.spec
  if (!scope || !config?.enabled) return { enabled: false as const }
  const configured = config.framework ?? 'auto'
  const candidates = configured === 'auto' ? await detect(scope) : [configured]
  const framework = use ? frameworkName(use) : candidates.length === 1 ? candidates[0] : undefined
  if (framework && !candidates.includes(framework)) throw new Error('Selected framework is outside the configured or detected choices')
  return {
    enabled: true as const, workspace: scope.entry.name, member: scope.member, checkout: scope.checkout, candidates, framework,
    ...(framework === 'native' ? await nativeDirectories(scope)
      : framework ? { directory: join(scope.checkout, externalPlans[framework]) } : {}),
  }
}
