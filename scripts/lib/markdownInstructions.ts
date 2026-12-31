import { readFile, realpath } from 'node:fs/promises'
import { writeAtomic, type BeforePublish } from './atomicFiles.ts'
import { digest, identity, type Installation, type InstalledSection, type LiveState } from './installRecords.ts'
import { basename, dirname, join } from 'node:path'

import type { MarkdownSectionTarget } from './metaTypes.ts'
import { REPO_ROOT_TOKEN } from './skillRendering.ts'
import type { LinkResult } from './symlink.ts'
import { pathExists } from './utils.ts'

function markers(section: string): { start: string, end: string } {
  if (!/^[a-z][a-z0-9-]*$/.test(section))
    throw new Error(`Invalid managed instruction section: ${section}`)
  return {
    start: `<!-- skills-managed:${section}:start -->`,
    end: `<!-- skills-managed:${section}:end -->`,
  }
}

function sectionRange(content: string, section: string): [number, number] | undefined {
  const { start, end } = markers(section)
  const startIndex = content.indexOf(start)
  const endIndex = content.indexOf(end)
  if (startIndex === -1 && endIndex === -1)
    return undefined
  if (startIndex === -1 || endIndex < startIndex
    || content.indexOf(start, startIndex + start.length) !== -1
    || content.indexOf(end, endIndex + end.length) !== -1)
    throw new Error(`Malformed managed instruction section: ${section}`)

  return [startIndex, endIndex + end.length]
}

export async function instructionFile(target: MarkdownSectionTarget): Promise<string> {
  for (const name of target.preferExisting ?? []) {
    const candidate = join(dirname(target.file), name)
    if (!await pathExists(candidate)) continue
    const content = await readFile(candidate, 'utf8')
    if (target.includeEmpty || content.trim()) return candidate
  }
  return target.file
}

export async function markdownBlock(target: MarkdownSectionTarget, root: string) {
  const source = (await readFile(join(root, target.source), 'utf8'))
    .replaceAll(REPO_ROOT_TOKEN, root)
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
    .trim()
  const { start, end } = markers(target.section)
  return `${start}\n${source}\n${end}`
}

export async function ensureMarkdownSection(target: MarkdownSectionTarget, root: string, options: {
  installation?: Installation, prepared?: string, adoptMatchingSections?: boolean
} = {}): Promise<LinkResult> {
  const { installation, prepared, adoptMatchingSections } = options
  const file = await instructionFile(target)
  const existed = await pathExists(file)
  const original = existed ? await readFile(file, 'utf8') : ''
  const block = prepared ?? await markdownBlock(target, root)
  const range = sectionRange(original, target.section)
  const item: InstalledSection = { kind: 'markdown-section', section: target.section, file, digest: digest(block) }
  const saved = installation?.installed.get(identity(item))
  if (installation && range) {
    const current = digest(original.slice(...range))
    if (!saved && current === item.digest) {
      if (!adoptMatchingSections) return { name: basename(file), target: dirname(file), status: 'exists' }
      await installation.adoptSection(item)
      return { name: `${basename(file)}#${target.section}`, target: dirname(file), status: 'adopted' }
    }
    if (saved?.kind !== 'markdown-section' || current !== saved.digest)
      return { name: `${basename(file)}#${target.section}`, target: dirname(file), status: 'conflict' }
  }
  const next = range
    ? original.slice(0, range[0]) + block + original.slice(range[1])
    : original + (original ? '\n\n' : '') + block + '\n'
  if (next !== original) {
    const write = async (beforePublish?: BeforePublish) => writeAtomic(existed ? await realpath(file) : file, next, existed ? original : null, beforePublish)
    if (installation) await installation.apply([item], write)
    else await write()
  }

  return {
    name: basename(file),
    target: dirname(file),
    status: next === original ? 'exists' : existed ? 'updated' : 'linked',
  }
}

async function removeBlock(file: string, content: string, [start, end]: [number, number]) {
  if (content.slice(start - 2, start) === '\n\n') start -= 2
  if (content[end] === '\n') end += 1
  await writeAtomic(await realpath(file), content.slice(0, start) + content.slice(end), content)
}

export async function inspectSection(item: InstalledSection, restore = false): Promise<LiveState> {
  if (!await pathExists(item.file)) return 'missing'
  const content = await readFile(item.file, 'utf8')
  const range = sectionRange(content, item.section)
  if (!range) return 'missing'
  if (digest(content.slice(...range)) !== item.digest) return 'modified'
  if (!restore) return 'present'
  await removeBlock(item.file, content, range)
  return 'restored'
}

export function instructionCandidates(target: MarkdownSectionTarget) {
  return new Set([target.file, ...(target.preferExisting ?? []).map(name => join(dirname(target.file), name))])
}

/** A marker identifies a possible older installation, not ownership by this checkout. */
export async function markedSections(file: string) {
  const text = await readFile(file, 'utf8')
  return new Set([...text.matchAll(/<!-- skills-managed:([a-z][a-z0-9-]*):start -->/g)].map(match => match[1]))
}

export async function removeMarkdownSections(target: MarkdownSectionTarget): Promise<LinkResult[]> {
  const files = instructionCandidates(target)
  const results: LinkResult[] = []
  for (const file of files) {
    if (!await pathExists(file))
      continue
    const content = await readFile(file, 'utf8')
    const range = sectionRange(content, target.section)
    if (!range)
      continue
    await removeBlock(file, content, range)
    results.push({ name: basename(file), target: dirname(file), status: 'removed' })
  }
  return results
}
