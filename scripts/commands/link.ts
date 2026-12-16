import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { readAgentManifests } from '../lib/agentManifests.ts'
import { createAgentLinks, removeAgentLinks } from '../lib/agents.ts'
import {
  installableSkills,
  localSkillSources as defaultLocalSkillSources,
  linkTargets as defaultLinkTargets,
} from '../lib/config.ts'
import { hostDestination, inspectInstalled, prepareInstallation, retireEntries } from '../lib/installation.ts'
import { linkDirectories, readReceipt, withInstallation, type Installation } from '../lib/installRecords.ts'
import { createInstructionLinks, removeInstructionLinks } from '../lib/instructionLinks.ts'
import { ensureJsonArrayEntries, ensureJsonObjectEntries, type PermissionMode } from '../lib/jsonConfig.ts'
import { ensureMarkdownSection } from '../lib/markdownInstructions.ts'
import type { LinkTarget, LocalSkillSource } from '../lib/metaTypes.ts'
import { createSkillLinks, removeSkillLinks } from '../lib/skillLinks.ts'
import { renderLocalInstallation, resolveRenderedInstructionSources } from '../lib/skillRendering.ts'
import { homePath, type LinkResult } from '../lib/symlink.ts'
import { repoRoot } from '../lib/utils.ts'

interface HostOptions {
  permissions?: PermissionMode
  adoptMatchingSections?: boolean
}

interface OrchestrateOptions extends HostOptions {
  localSkillSources?: readonly LocalSkillSource[]
  root?: string
  targets?: readonly LinkTarget[]
}

type Plan = Awaited<ReturnType<typeof prepareInstallation>>

async function installPlan(plan: Plan, installation: Installation, root: string, sources: readonly LocalSkillSource[], agents: string[], { permissions, adoptMatchingSections }: HostOptions = {}) {
  const results: LinkResult[] = []
  const protectedDirs = new Set<string>()
  for (const item of installation.installed.values()) {
    if (item.kind === 'link' && await inspectInstalled(item) === 'modified') protectedDirs.add(dirname(item.file))
  }
  for (const { target, entries, block } of plan.rows) {
    if (target.kind === 'markdown-section') {
      results.push(await ensureMarkdownSection(target, root, { installation, prepared: block, adoptMatchingSections }))
    }
    else if (target.kind === 'json-array') {
      results.push(...await ensureJsonArrayEntries({ ...target, values: target.include, permissions, installation }))
    }
    else if (target.kind === 'json-object') {
      results.push(...await ensureJsonObjectEntries({ ...target, permissions, installation }))
    }
    else if (installation.reserved.has(target.dir)) {
      results.push({ target: target.dir, name: 'managed separately by --target', status: 'conflict' })
    }
    else if (protectedDirs.has(target.dir)) {
      results.push({ target: target.dir, name: 'changed link; directory skipped', status: 'conflict' })
    }
    else {
      await installation.apply(entries, async () => {
        if (target.kind === 'agent') {
          results.push(...await createAgentLinks({ format: target.format, names: agents, root, target: target.dir }))
        }
        else if (target.kind === 'skill') {
          results.push(...await createSkillLinks({ root, installableSkills: target.include, targets: [target.dir] }))
        }
        else {
          const instructions = resolveRenderedInstructionSources(sources, target.include)
          results.push(...await createInstructionLinks({ root, instructions, targets: [target.dir] }))
        }
      })
    }
  }
  results.push(...await retireEntries(installation, plan.desired))
  return results
}

export async function linkAll({
  localSkillSources = defaultLocalSkillSources, permissions, adoptMatchingSections, root = repoRoot(), targets = defaultLinkTargets,
}: OrchestrateOptions = {}): Promise<LinkResult[]> {
  return withInstallation(root, 'configured', inspectInstalled, async installation => {
    const agents = (await readAgentManifests(root)).map(role => role.name)
    const plan = await prepareInstallation(root, targets, agents)
    const published = await renderLocalInstallation({ root, localSkillSources })
    return installPlan(plan, installation, root, localSkillSources, published, { permissions, adoptMatchingSections })
  })
}

/** Pre-record installations can prove link ownership by the checkout path, not by JSON values. */
async function removeLegacyLinks(root: string, targets: readonly LinkTarget[], installation?: Installation) {
  const results: LinkResult[] = []
  for (const target of targets) {
    if (!('dir' in target)) continue
    const dir = await hostDestination(resolve(homePath(target.dir)))
    if (installation?.reserved.has(dir) || (installation && [...installation.installed.values()].some(item => item.kind === 'link' && dirname(item.file) === dir))) continue
    if (target.kind === 'agent') results.push(...await removeAgentLinks({ format: target.format, root, target: dir }))
    else if (target.kind === 'skill') results.push(...await removeSkillLinks({ root, targets: [dir] }))
    else results.push(...await removeInstructionLinks({ root, targets: [dir] }))
  }
  return results
}

export async function unlinkAll({ root = repoRoot(), targets = defaultLinkTargets }: OrchestrateOptions = {}): Promise<LinkResult[]> {
  return withInstallation(root, 'configured', inspectInstalled, async installation => [
    ...await retireEntries(installation, new Map()),
    ...await removeLegacyLinks(root, targets, installation),
  ])
}

function parseOptions(args: string[], linking: boolean) {
  const targets: string[] = []
  let permissions: PermissionMode | undefined
  let adoptMatchingSections = false
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (linking && arg === '--adopt-matching-sections' && !adoptMatchingSections) {
      adoptMatchingSections = true
      continue
    }
    if (linking && arg === '--permissions') {
      const mode = args[++index]
      if (permissions || (mode !== 'add' && mode !== 'replace')) throw new Error('Expected --permissions add|replace once')
      permissions = mode
      continue
    }
    if (arg === '--target') {
      const value = args[++index]
      if (!value || value.startsWith('--')) throw new Error('--target requires a path')
      targets.push(resolve(homePath(value)))
      continue
    }
    throw new Error(`Unknown argument: ${arg}`)
  }
  if ((permissions || adoptMatchingSections) && targets.length) throw new Error('Cannot combine host options with --target')
  return { targets, permissions, adoptMatchingSections }
}

function printResults(results: LinkResult[]): void {
  if (!results.length) console.log('No skill links changed.')
  for (const result of results) console.log(`${result.status}: ${result.target}/${result.name}`)
  if (results.some(result => result.status === 'permission-required'))
    console.warn('Host access may be incomplete. Review the missing grants before using link --permissions add.')
  if (results.some(result => result.status === 'conflict'))
    console.warn('Conflicting host settings were preserved; review them before relying on this installation.')
}

export async function runLink(args: string[]): Promise<void> {
  const { targets, permissions, adoptMatchingSections } = parseOptions(args, true)
  if (!targets.length) return printResults(await linkAll({ permissions, adoptMatchingSections }))
  const root = repoRoot()
  await renderLocalInstallation()
  for (const target of targets) {
    const dir = await hostDestination(target)
    await mkdir(dir, { recursive: true })
    const plan = await prepareInstallation(root, [{ kind: 'skill', dir, include: installableSkills }], [])
    printResults(await withInstallation(root, dir, inspectInstalled, state => installPlan(plan, state, root, [], [])))
  }
}

export async function runUnlink(args: string[]): Promise<void> {
  const { targets } = parseOptions(args, false)
  if (!targets.length) return printResults(await unlinkAll())
  const root = repoRoot()
  for (const target of targets) {
    const dir = await hostDestination(target)
    const rows: LinkTarget[] = [{ kind: 'skill', dir, include: [] }, { kind: 'rule', dir, include: [] }]
    if (linkDirectories((await readReceipt(root)).receipt).has(dir)) throw new Error(`Directory belongs to configured hosts, not --target: ${dir}`)
    if (!(await readReceipt(root, dir)).original) printResults(await removeLegacyLinks(root, rows))
    else printResults(await withInstallation(root, dir, inspectInstalled, async state => [
      ...await retireEntries(state, new Map()), ...await removeLegacyLinks(root, rows, state),
    ]))
  }
}
