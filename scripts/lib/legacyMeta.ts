import { isDeepStrictEqual as equal } from 'node:util'
import type { LinkTarget, LocalMeta, SharedMeta, SkillsConfig, TargetChoice } from './metaTypes.ts'
import type { AgentManifest } from './agentManifests.ts'
import { buildConfig, sourceNames, targetKey } from './skillRegistry.ts'

export type LegacyMeta = SkillsConfig & { Skill?: Record<string, string> }

function targetChoice(row: LinkTarget, defaults: Map<string, LinkTarget>, known: Set<string>): TargetChoice {
  const key = targetKey(row)
  const target = defaults.get(key)
  if (!target) return row
  if (equal(row, target)) return key
  if ((row.kind === 'skill' || row.kind === 'rule') && row.kind === target.kind && row.include.length > 0) {
    // Compare the old host selection only against skills that existed at the time.
    const exclude = target.include.filter(name => known.has(name) && !row.include.includes(name))
    const prior = target.include.filter(name => known.has(name) && !exclude.includes(name))
    if (equal({ ...target, include: prior }, row)) return exclude.length ? { from: key, exclude } : key
  }
  return row
}

/** A supplied historical template distinguishes deliberate removals from later additions. */
export function legacyOverrides(legacy: LegacyMeta, shared: SharedMeta, manifests: AgentManifest[], base?: LegacyMeta): LocalMeta {
  const local: LocalMeta = {}
  const old = base ?? shared
  const existing = new Set(sourceNames(legacy))
  const known = new Set([...existing, ...Object.values(legacy.Skill ?? {}), ...(base ? sourceNames(base) : [])])
  // Older complete catalogs predate document-owned short entries. Keep their short delivery.
  const sources = legacy.localSkillSources.map(source => {
    const current = shared.localSkillSources.find(item => item.name === source.name)
    // Never republish an old private note index as a globally installed skill.
    if (source.kind === 'document' && source.source === 'knowledge/INDEX.md' && current?.name === 'personal-knowledge') return current
    return source.kind === 'document' && !source.entry && current?.kind === 'document' && current.entry
      ? { ...source, entry: current.entry } : source
  }).filter(source => !equal(source, old.localSkillSources.find(item => item.name === source.name)))
  if (sources.length) local.localSkillSources = sources
  const removed = old.localSkillSources.filter(source => known.has(source.name) && !existing.has(source.name))
  if (removed.length) local.excludeSources = removed.map(source => source.name)
  const vendors: NonNullable<LocalMeta['vendors']> = {}
  for (const [name, vendor] of Object.entries(legacy.vendors)) {
    const original = old.vendors[name]
    if (!original) vendors[name] = vendor
    else {
      const priorSkills = Object.fromEntries(Object.entries(original.skills).filter(([, output]) => known.has(output)))
      if (!equal(vendor, { ...original, skills: priorSkills })) vendors[name] = vendor
    }
  }
  for (const [name, vendor] of Object.entries(old.vendors)) {
    if (!Object.hasOwn(legacy.vendors, name) && Object.values(vendor.skills).some(skill => known.has(skill))) vendors[name] = null
  }
  if (Object.keys(vendors).length) local.vendors = vendors
  const exclusive = new Set(manifests.flatMap(manifest => manifest.agentOnlySkills ?? []))
  const disabled = [...existing].filter(name => !legacy.installableSkills.includes(name) && !exclusive.has(name))
  if (disabled.length) local.excludeSkills = disabled
  if (!equal(legacy.alwaysOnInstructionSkills, old.alwaysOnInstructionSkills.filter(name => known.has(name))))
    local.alwaysOnInstructionSkills = legacy.alwaysOnInstructionSkills

  const current = buildConfig(shared, local, manifests)
  const targets = new Map(current.linkTargets.map(target => [targetKey(target), target]))
  const choices = legacy.linkTargets.map(row => {
    if (row.kind === 'markdown-section') {
      const oldDocument = old.localSkillSources.find(item => item.name === row.section)
      const resolved = targets.get(targetKey(row))
      if (oldDocument?.kind === 'document' && row.source === (oldDocument.entry ?? oldDocument.source) && resolved?.kind === 'markdown-section')
        return targetChoice({ ...row, source: resolved.source }, targets, known)
    }
    const safe = row.kind === 'skill' ? { ...row, include: row.include.filter(name => !exclusive.has(name)) } : row
    return targetChoice(safe, targets, known)
  })
  if (!equal(choices, [...targets.keys()])) local.linkTargets = choices
  return local
}
