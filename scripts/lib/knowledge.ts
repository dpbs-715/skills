import { isUtf8 } from 'node:buffer'
import { mkdir, mkdtemp, readdir, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, win32 } from 'node:path'
import { withFileLock, writeAtomic } from './atomicFiles.ts'
import { addNoteMetadata, readNoteMetadata, singleLine, validateTags } from './knowledgeMetadata.ts'

import { assertOwnedDirectory, pathExists, repoRoot } from './utils.ts'

export interface KnowledgeIndexEntry {
  path: string
  slug: string
  summary: string
  tags: string[]
  whenToRead?: string
}

export interface AddKnowledgeNoteOptions {
  root?: string
  slug: string
  summary?: string
  tags?: readonly string[]
  title?: string
  whenToRead?: string
}

interface KnowledgeRootOptions {
  root?: string
}

const KNOWLEDGE_DIR = 'knowledge'
const NOTES_DIR = 'notes'
const INDEX_FILE = 'INDEX.md'
const NOTE_EXTENSION = '.md'
const INDEX_SEPARATOR = '\u2014'
const INDEX_WHEN_TO_READ_PREFIX = '  - **When to read** '
const SUMMARY_LIMIT = 160
const SUMMARY_END = '<!-- end-summary -->'
const DEFAULT_INDEX_PREAMBLE = '# Knowledge Index\n\n## Notes'

function normalizeIndexPath(path: string): string {
  return path.replaceAll('\\', '/')
}

function knowledgeDir(root: string): string {
  return join(root, KNOWLEDGE_DIR)
}

function notesDir(root: string): string {
  return join(knowledgeDir(root), NOTES_DIR)
}

function indexFile(root: string): string {
  return join(knowledgeDir(root), INDEX_FILE)
}

function parseSummaryAndTags(text: string): Pick<KnowledgeIndexEntry, 'summary' | 'tags'> {
  const tags: string[] = []
  let summary = text.trim()

  while (summary.length > 0) {
    if (summary.endsWith(SUMMARY_END)) {
      summary = summary.slice(0, -SUMMARY_END.length)
      break
    }
    const match = summary.match(/^(.*?)\s*`([^`]+)`\s*$/u)
    if (!match)
      break

    tags.unshift(match[2])
    summary = match[1].trimEnd()
  }

  return { summary: summary.trim(), tags }
}

export function parseKnowledgeIndex(markdown: string): KnowledgeIndexEntry[] {
  const entries: KnowledgeIndexEntry[] = []
  const lines = markdown.split(/\r?\n/u)

  const heading = lines.findIndex(line => line.trim() === '## Notes')
  for (const [index, line] of lines.entries()) {
    if (index <= heading) continue
    const match = line.match(/^- \[([^\]]+)\]\(([^)]+)\)(?:\s+\u2014\s*(.*))?$/u)
    if (!match)
      continue

    const details = parseSummaryAndTags(match[3] ?? '')
    const nextLine = lines[index + 1]
    const whenToRead = nextLine?.startsWith(INDEX_WHEN_TO_READ_PREFIX)
      ? nextLine.slice(INDEX_WHEN_TO_READ_PREFIX.length).trim()
      : undefined
    entries.push({
      path: normalizeIndexPath(match[2]),
      slug: match[1],
      summary: details.summary,
      tags: details.tags,
      ...(whenToRead && { whenToRead }),
    })
  }

  return entries
}

export async function readKnowledgeText(file: string) {
  const bytes = await readFile(file)
  if (!isUtf8(bytes) || bytes.includes(0)) throw new Error(`${file}: expected UTF-8 Markdown; check the encoding before retrying.`)
  return bytes.toString('utf8')
}

export async function listKnowledgeNotes({
  root = repoRoot(),
}: KnowledgeRootOptions = {}): Promise<KnowledgeIndexEntry[]> {
  return (await indexSnapshot(root)).entries
}

function formatKnowledgeIndexEntry(entry: KnowledgeIndexEntry): string {
  const tags = entry.tags.map(tag => `\`${tag}\``)
  // Preserve inline code at the end of a summary without changing ordinary legacy entries.
  const summary = entry.summary.endsWith('`') || entry.summary.endsWith(SUMMARY_END) ? entry.summary + SUMMARY_END : entry.summary
  const details = [summary, ...tags].filter(Boolean).join(' ')
  const suffix = details ? ` ${INDEX_SEPARATOR} ${details}` : ''

  const scene = entry.whenToRead ? `\n${INDEX_WHEN_TO_READ_PREFIX}${entry.whenToRead}` : ''
  return `- [${entry.slug}](${entry.path})${suffix}${scene}`
}

function indexPreamble(markdown: string): string {
  const lines = markdown.split(/\r?\n/u)
  const notesHeading = lines.findIndex(line => line.trim() === '## Notes')

  if (notesHeading === -1)
    return DEFAULT_INDEX_PREAMBLE

  return lines.slice(0, notesHeading + 1).join('\n').trimEnd()
}

async function indexSnapshot(root: string) {
  const original = await pathExists(indexFile(root)) ? await readKnowledgeText(indexFile(root)) : null
  return { original, entries: parseKnowledgeIndex(original ?? '') }
}

function sortEntries(entries: KnowledgeIndexEntry[]): KnowledgeIndexEntry[] {
  return [...entries].sort((left, right) => left.path.localeCompare(right.path))
}

async function writeKnowledgeIndex(root: string, entries: KnowledgeIndexEntry[], original: string | null): Promise<void> {
  const preamble = indexPreamble(original ?? '')
  const body = sortEntries(entries).map(formatKnowledgeIndexEntry).join('\n')
  const content = body ? `${preamble}\n\n${body}\n` : `${preamble}\n\n`

  await writeAtomic(indexFile(root), content, original)
}

function slugFromIndexPath(path: string): string {
  const normalized = normalizeIndexPath(path)
  const prefix = `${NOTES_DIR}/`

  if (normalized.startsWith(prefix) && normalized.endsWith(NOTE_EXTENSION))
    return normalized.slice(prefix.length, -NOTE_EXTENSION.length)

  return normalized
}

function indexPathForNote(root: string, path: string): string {
  return normalizeIndexPath(relative(knowledgeDir(root), path))
}

async function listNoteFiles(dir: string): Promise<string[]> {
  if (!await pathExists(dir))
    return []

  const files: string[] = []
  const entries = await readdir(dir, { withFileTypes: true })

  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.name.startsWith('.'))
      continue

    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...await listNoteFiles(path))
      continue
    }

    if (entry.isFile() && entry.name.endsWith(NOTE_EXTENSION))
      files.push(path)
  }

  return files
}

export function firstParagraphSummary(markdown: string): string {
  const paragraph: string[] = []

  for (const [index, line] of markdown.split(/\r?\n/u).entries()) {
    const trimmed = line.trim()
    if (index === 0 && /^#\s+/u.test(trimmed))
      continue

    if (trimmed.length === 0) {
      if (paragraph.length > 0)
        break
      continue
    }

    if (/^#{1,6}\s+/u.test(trimmed)) {
      if (paragraph.length > 0)
        break
      continue
    }

    if (trimmed.startsWith('```')) {
      if (paragraph.length > 0)
        break
      continue
    }

    paragraph.push(trimmed)
  }

  const summary = paragraph.join(' ').replaceAll(/\s+/gu, ' ').trim()
  if (summary.length <= SUMMARY_LIMIT)
    return summary

  return `${summary.slice(0, SUMMARY_LIMIT - 3).trimEnd()}...`
}

async function withKnowledgeLock<T>(root: string, action: () => Promise<T>) {
  await assertOwnedDirectory(knowledgeDir(root))
  await mkdir(knowledgeDir(root), { recursive: true })
  return withFileLock(`${indexFile(root)}.lock`, action)
}

async function scanNotes(root: string, snapshot: Awaited<ReturnType<typeof indexSnapshot>>) {
  await assertOwnedDirectory(notesDir(root))
  const existingByPath = new Map(snapshot.entries.map(entry => [entry.path, entry]))
  const entries: KnowledgeIndexEntry[] = []
  const changes: { path: string, file: string, original: string, fields: { summary?: string, tags?: string[] } }[] = []

  for (const file of await listNoteFiles(notesDir(root))) {
    const path = indexPathForNote(root, file)
    const existing = existingByPath.get(path)
    const original = await readKnowledgeText(file)
    const metadata = readNoteMetadata(original, path)
    const summary = metadata.summary ?? existing?.summary ?? firstParagraphSummary(metadata.body)
    const tags = metadata.tags ? [...metadata.tags] : existing?.tags ?? []
    entries.push({ path, slug: slugFromIndexPath(path), summary, tags,
      ...(metadata.whenToRead && { whenToRead: metadata.whenToRead }) })
    if (metadata.summary === undefined || metadata.tags === undefined) {
      changes.push({ path, file, original, fields: {
        ...(metadata.summary === undefined && { summary }),
        ...(metadata.tags === undefined && { tags }),
      } })
    }
  }
  return { entries: sortEntries(entries), changes }
}

export async function reindexKnowledge({ root = repoRoot() }: KnowledgeRootOptions = {}): Promise<KnowledgeIndexEntry[]> {
  return withKnowledgeLock(root, async () => {
    const snapshot = await indexSnapshot(root)
    const { entries } = await scanNotes(root, snapshot)
    await writeKnowledgeIndex(root, entries, snapshot.original)
    return entries
  })
}

export async function migrateKnowledge({ root = repoRoot(), write = false }: KnowledgeRootOptions & { write?: boolean } = {}) {
  async function migrate() {
    const snapshot = await indexSnapshot(root)
    const { changes } = await scanNotes(root, snapshot)
    const plan = changes.map(({ path, fields }) => ({ path, fields }))
    const updates = changes.map(change => {
      const next = addNoteMetadata(change.original, change.fields)
      readNoteMetadata(next, change.path)
      return { ...change, next }
    })
    if (!write || !changes.length) return { plan, backup: undefined }
    const directory = join(root, 'local/note-backups')
    await assertOwnedDirectory(join(root, 'local'))
    await assertOwnedDirectory(directory)
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const backup = await mkdtemp(join(directory, 'notes-'))
    try {
      for (const { path, original } of updates) {
        const target = join(backup, path)
        await mkdir(dirname(target), { recursive: true, mode: 0o700 })
        await writeAtomic(target, original, null)
      }
      for (const { file, next, original } of updates) await writeAtomic(file, next, original)
    }
    catch (error) {
      throw new Error(`Note migration stopped; inspect backups in ${backup} before retrying. ${error}`, { cause: error })
    }
    return { plan, backup }
  }
  return write ? withKnowledgeLock(root, migrate) : migrate()
}

export function assertSafeSlug(slug: string): string {
  const normalized = normalizeIndexPath(slug)
  const segments = normalized.split('/')

  if (
    normalized.length === 0
    || /[\r\n\])]/u.test(normalized)
    || normalized.endsWith('/')
    || isAbsolute(normalized)
    || win32.isAbsolute(slug)
    || segments.some(segment => segment.length === 0 || segment === '.' || segment === '..' || segment.startsWith('.'))
  ) {
    throw new Error(`Invalid note slug: ${slug}`)
  }

  return normalized
}

function titleFromSlug(slug: string): string {
  const lastSegment = slug.split('/').at(-1) ?? slug
  return lastSegment
    .split(/[-_]+/u)
    .filter(Boolean)
    .map(word => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(' ')
}

export async function addKnowledgeNote({
  root = repoRoot(),
  slug,
  summary = '',
  tags = [],
  title = titleFromSlug(assertSafeSlug(slug)),
  whenToRead,
}: AddKnowledgeNoteOptions): Promise<KnowledgeIndexEntry> {
  const safeSlug = assertSafeSlug(slug)
  const rootNotesDir = notesDir(root)
  const notePath = resolve(rootNotesDir, `${safeSlug}${NOTE_EXTENSION}`)
  const relativeNotePath = relative(rootNotesDir, notePath)

  if (relativeNotePath.startsWith('..') || isAbsolute(relativeNotePath))
    throw new Error(`Invalid note slug: ${slug}`)

  const path = `${NOTES_DIR}/${safeSlug}${NOTE_EXTENSION}`

  validateTags(tags, path)
  const scene = whenToRead?.trim().replace(/\s+/gu, ' ')
  const entry: KnowledgeIndexEntry = {
    path, slug: safeSlug, summary: singleLine(summary), tags: [...tags], ...(scene && { whenToRead: scene }),
  }
  return withKnowledgeLock(root, async () => {
    let parent = rootNotesDir
    await assertOwnedDirectory(parent)
    for (const part of safeSlug.split('/').slice(0, -1)) {
      parent = join(parent, part)
      await assertOwnedDirectory(parent)
    }
    if (await pathExists(notePath)) throw new Error(`Note already exists: ${path}`)
    await mkdir(dirname(notePath), { recursive: true })
    const body = `# ${title}\n${entry.summary ? `\n${entry.summary}\n` : ''}`
    await writeAtomic(notePath, addNoteMetadata(body, entry), null)
    try {
      const snapshot = await indexSnapshot(root)
      const entries = snapshot.original === null ? (await scanNotes(root, snapshot)).entries
        : [...snapshot.entries.filter(existing => existing.path !== path), entry]
      await writeKnowledgeIndex(root, entries, snapshot.original)
    }
    catch (error) {
      throw new Error(`Saved ${path}, but indexing failed. Fix the error and run pnpm skills note reindex: ${error}`, { cause: error })
    }
    return entry
  })
}
