import { lstat, readlink, realpath, stat, unlink } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { readAgentManifests } from './agentManifests.ts'
import { digest, explicitReceipts, identity, readReceipt, type Installation, type Installed, type InstalledLink, type LiveState } from './installRecords.ts'
import { inspectJson } from './jsonConfig.ts'
import { inspectSection, instructionCandidates, instructionFile, markdownBlock, markedSections } from './markdownInstructions.ts'
import type { LinkTarget } from './metaTypes.ts'
import { REPO_ROOT_TOKEN } from './skillRendering.ts'
import { homePath, type LinkResult } from './symlink.ts'
import { pathExists } from './utils.ts'

interface Prepared {
  target: LinkTarget
  entries: Installed[]
  block?: string
}

function expandKey(key: string, root: string): string {
  if (!key.includes(REPO_ROOT_TOKEN)) return key
  const path = key.replaceAll(REPO_ROOT_TOKEN, () => root)
  const local = relative(homePath('~'), path)
  if (!local) return '~'
  if (local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) return path
  return `~/${local.split(sep).join('/')}`
}

/** Use the physical destination for both existing entries and new children of a linked directory. */
export async function hostDestination(path: string): Promise<string> {
  if (await pathExists(path)) return realpath(path)
  const parent = dirname(path)
  if (path === parent) throw new Error(`Missing filesystem root: ${path}`)
  return join(await hostDestination(parent), basename(path))
}

/** Resolve preferences and template substitutions once, before the first host write. */
export async function prepareInstallation(root: string, targets: readonly LinkTarget[], agents: string[]) {
  const rows: Prepared[] = []
  const desired = new Map<string, Installed>()
  for (const row of targets) {
    if ('dir' in row) {
      const dir = await hostDestination(resolve(homePath(row.dir)))
      if (row.kind === 'skill' && !row.createIfParentExists ? !await pathExists(dir) : !await pathExists(dirname(dir))) continue
      const names = row.kind === 'agent' ? agents : row.include
      const entries = names.map((name): InstalledLink => {
        const source = row.kind === 'agent' ? join('agents', row.format, `${name}.md`)
          : row.kind === 'rule' ? join(name, 'SKILL.md') : name
        return { kind: 'link', file: join(dir, row.kind === 'skill' ? name : `${name}.md`), source: resolve(root, 'generated', source) }
      })
      rows.push({ target: { ...row, dir }, entries })
      continue
    }
    let file = resolve(homePath(row.file))
    if (!await pathExists(dirname(file))) continue
    if (row.kind === 'markdown-section') file = await instructionFile({ ...row, file })
    file = await hostDestination(file)
    if (row.kind === 'markdown-section') {
      const block = await markdownBlock(row, root)
      rows.push({ target: { ...row, file, preferExisting: [] }, block,
        entries: [{ kind: row.kind, section: row.section, file, digest: digest(block) }] })
    }
    else if (row.kind === 'json-array') {
      const path = typeof row.property === 'string' ? [row.property] : [...row.property]
      const include = [...new Set(row.include.map(value => value.replaceAll(REPO_ROOT_TOKEN, () => root)))]
      rows.push({ target: { ...row, file, include }, entries: include.map(value => ({ kind: 'json-array', file, path, value })) })
    }
    else {
      const entries = row.entries.map(({ key, value }) => ({ key: expandKey(key, root), value }))
      rows.push({ target: { ...row, file, entries }, entries: entries.map(({ key, value }) => ({ kind: 'json-object', file, path: [...row.path, key], value })) })
    }
  }
  for (const { entries } of rows) {
    for (const item of entries) {
      const key = identity(item)
      if (desired.has(key)) throw new Error(`Duplicate installation destination in ${item.file}`)
      desired.set(key, item)
    }
  }
  return { rows, desired }
}

export async function inspectInstalled(item: Installed, restore = false): Promise<LiveState> {
  if (!await pathExists(item.file)) return 'missing'
  if (await realpath(dirname(item.file)) !== dirname(item.file)) return 'modified'
  const symlink = (await lstat(item.file)).isSymbolicLink()
  if (item.kind === 'link') {
    if (!symlink || resolve(dirname(item.file), await readlink(item.file)) !== item.source) return 'modified'
    if (!restore) return 'present'
    await unlink(item.file)
    return 'restored'
  }
  if (symlink) return 'modified'
  if (item.kind === 'markdown-section') return inspectSection(item, restore)
  return inspectJson(item, restore)
}

function label(item: Installed) {
  if (item.kind === 'link') return basename(item.file)
  return `${basename(item.file)}#${item.kind === 'markdown-section' ? item.section : item.path.join('.')}`
}

export async function installationStatus(root: string, targets: readonly LinkTarget[]) {
  const { receipt } = await readReceipt(root)
  const agents = (await readAgentManifests(root)).map(role => role.name)
  const { desired } = await prepareInstallation(root, targets, agents)
  const installed = new Map(receipt.installed.map(item => [identity(item), item]))
  const pending = [...receipt.pending]
  for (const explicit of await explicitReceipts(root)) {
    pending.push(...explicit.pending)
    for (const item of explicit.installed) {
      desired.set(identity(item), item)
      installed.set(identity(item), item)
    }
  }
  const results: { name: string, status: string }[] = []
  for (const [key, item] of new Map([...desired, ...installed])) {
    const name = join(dirname(item.file), label(item))
    try {
      const live = await inspectInstalled(item)
      const wanted = desired.get(key)
      const status = live !== 'present' ? live : !wanted ? 'retired'
        : item.kind === 'link' && !await pathExists(item.source) ? 'dangling'
          : !installed.has(key) ? 'untracked' : await inspectInstalled(wanted) === 'present' ? 'installed' : 'outdated'
      results.push({ name, status })
    }
    catch { results.push({ name, status: 'unreadable' }) }
  }
  for (const item of pending) results.push({ name: join(dirname(item.file), label(item)), status: 'pending' })
  const known = new Set(results.map(row => row.name))
  // Prefer recorded/selected spelling. Pi probes both AGENTS.md and AGENTS.MD,
  // which can refer to the same file on case-insensitive hosts.
  const candidates = new Set<string>()
  for (const item of [...installed.values(), ...desired.values()]) {
    if (item.kind === 'markdown-section') candidates.add(item.file)
  }
  for (const target of targets) {
    if (target.kind !== 'markdown-section') continue
    for (const file of instructionCandidates({ ...target, file: resolve(homePath(target.file)) })) candidates.add(file)
  }
  const seen = new Set<string>()
  for (const file of candidates) {
    try {
      if (!await pathExists(file)) continue
      const { dev, ino } = await stat(file, { bigint: true })
      const id = `${dev}:${ino}`
      if (seen.has(id)) continue
      seen.add(id)
      const path = await realpath(file)
      for (const section of await markedSections(path)) {
        const name = `${path}#${section}`
        if (!known.has(name)) results.push({ name, status: 'untracked' })
        known.add(name)
      }
    }
    catch { results.push({ name: file, status: 'unreadable' }) }
  }
  return results
}

/** Never undo a user edit or remove a value merely because the current config requests it. */
export async function retireEntries(installation: Installation, desired: Map<string, Installed>) {
  const results: LinkResult[] = []
  for (const [key, item] of [...installation.installed].reverse()) {
    if (desired.has(key)) continue
    const live = await inspectInstalled(item)
    if (live === 'modified' || (live === 'present' && await inspectInstalled(item, true) !== 'restored')) {
      results.push({ status: 'conflict', name: label(item), target: dirname(item.file) })
      continue
    }
    if (live === 'present') results.push({ status: 'removed', name: label(item), target: dirname(item.file) })
    await installation.forget(item)
  }
  return results
}
