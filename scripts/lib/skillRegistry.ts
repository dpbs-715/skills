import { roleSkillNames, type AgentManifest } from './agentManifests.ts'
import type { LinkTarget, LocalMeta, LocalSkillSource, SharedMeta, SkillsConfig, SkillSources, TargetChoice, VendorSkillMeta } from './metaTypes.ts'

export function assertVendorMappings(vendors: Record<string, VendorSkillMeta>): void {
  const outputs = new Map<string, string>()
  for (const [name, vendor] of Object.entries(vendors)) {
    if (!/^[\w-][\w.-]*$/.test(name) || !vendor.source || !Object.keys(vendor.skills).length)
      throw new Error(`Invalid vendor configuration: ${name}`)
    for (const [source, output] of Object.entries(vendor.skills)) {
      assertSkillName(output)
      const existing = outputs.get(output)
      if (existing)
        throw new Error(`Duplicate output skill mapping: ${output} (${existing}, ${name}/${source})`)
      outputs.set(output, `${name}/${source}`)
    }
  }
}

function assertSkillName(name: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name === 'agents')
    throw new Error(`Invalid output skill: ${name}`)
}

function unique(names: readonly string[], label: string) {
  const duplicate = names.find((name, index) => names.indexOf(name) !== index)
  if (duplicate) throw new Error(`Duplicate ${label}: ${duplicate}; keep one registration.`)
}

export function sourceNames(sources: SkillSources): string[] {
  return [...sources.localSkillSources.map(source => source.name), ...Object.values(sources.vendors).flatMap(vendor => Object.values(vendor.skills))]
}

function sourceMap(sources: readonly LocalSkillSource[]) {
  unique(sources.map(source => source.name), 'local skill source')
  return new Map(sources.map(source => [source.name, source] as const))
}

function mergeSources(shared: SharedMeta, local: LocalMeta): SkillSources {
  const sources = sourceMap(shared.localSkillSources)
  for (const [name, source] of sourceMap(local.localSkillSources ?? [])) sources.set(name, source)
  for (const name of local.excludeSources ?? []) sources.delete(name)
  const vendors = { ...shared.vendors }
  for (const [name, vendor] of Object.entries(local.vendors ?? {})) {
    if (vendor === null) delete vendors[name]
    else vendors[name] = vendor
  }
  assertVendorMappings(vendors)
  return { localSkillSources: [...sources.values()], vendors }
}

export function targetKey(target: LinkTarget): string {
  if ('dir' in target) return target.dir
  if (target.kind === 'markdown-section') return `${target.file}#${target.section}`
  const path = target.kind === 'json-object' ? target.path : target.property
  return `${target.file}#${typeof path === 'string' ? path : path.join('.')}`
}

function selectTarget(choice: TargetChoice, defaults: Map<string, LinkTarget>): LinkTarget {
  if (typeof choice !== 'string' && 'kind' in choice) return choice
  const key = typeof choice === 'string' ? choice : choice.from
  const target = defaults.get(key)
  if (!target) throw new Error(`Unknown link target ${key}; check meta.ts against the shared destinations.`)
  if (typeof choice === 'string') return target
  if (target.kind !== 'skill' && target.kind !== 'rule') throw new Error(`Expected a skill or rule target: ${key}`)
  return { ...target, dir: choice.dir ?? target.dir, include: target.include.filter(name => !choice.exclude?.includes(name)) }
}

export function buildConfig(shared: SharedMeta, local: LocalMeta, manifests: AgentManifest[]): SkillsConfig {
  const sources = mergeSources(shared, local)
  const registered = sourceNames(sources)
  registered.forEach(assertSkillName)
  unique(registered, 'output skill')
  const agentOnlySkills = roleSkillNames(manifests, registered)
  const disabled = new Set(local.excludeSkills)
  const installableSkills = registered.filter(name => !agentOnlySkills.includes(name) && !disabled.has(name))
  const documents = new Map(sources.localSkillSources.filter(source => source.kind === 'document').map(source => [source.name, source]))
  for (const document of documents.values()) {
    if (!document.source?.trim() || (document.entry !== undefined && (!document.entry.trim() || document.entry === document.source)))
      throw new Error(`Invalid document or short entry for ${document.name}; omit entry for full content.`)
  }
  const alwaysOnInstructionSkills = (local.alwaysOnInstructionSkills ?? shared.alwaysOnInstructionSkills).filter(name => !disabled.has(name))
  unique(alwaysOnInstructionSkills, 'always-on instruction')
  for (const name of alwaysOnInstructionSkills) {
    if (!documents.has(name) || !installableSkills.includes(name))
      throw new Error(`Unknown, non-document or role-only always-on instruction: ${name}; check the shared rule list.`)
  }
  const defaults = shared.createLinkTargets(installableSkills, alwaysOnInstructionSkills, documents)
  const byKey = new Map(defaults.map(target => [targetKey(target), target]))
  const linkTargets: LinkTarget[] = []
  for (const choice of [...(local.linkTargets ?? defaults), ...(local.addTargets ?? [])]) {
    const target = selectTarget(choice, byKey)
    if (local.excludeTargets?.includes(targetKey(target)) || local.excludeTargets?.includes('file' in target ? target.file : target.dir)) continue
    if (target.kind === 'markdown-section' && disabled.has(target.section)) continue
    if (target.kind === 'markdown-section' && agentOnlySkills.includes(target.section))
      throw new Error(`Role-only skill ${target.section} cannot be a managed global section.`)
    if (target.kind === 'skill' || target.kind === 'rule') {
      const include = target.include.filter(name => !disabled.has(name))
      unique(include, `entry for ${target.dir}`)
      for (const name of include) {
        if (!installableSkills.includes(name)) throw new Error(`Unknown or role-only skill ${name} in global target ${target.dir}; remove this include.`)
        if (target.kind === 'rule' && !documents.has(name)) throw new Error(`${target.dir}: rule ${name} must be document-backed.`)
      }
      linkTargets.push({ ...target, include })
    }
    else linkTargets.push(target)
  }
  unique(linkTargets.map(targetKey), 'link target')
  return { ...sources, agentOnlySkills, alwaysOnInstructionSkills, installableSkills, linkTargets }
}
