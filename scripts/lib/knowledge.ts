import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, win32 } from 'node:path'
import { isMap, parseDocument, stringify } from 'yaml'

import { pathExists, repoRoot } from './utils.ts'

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

  for (const [index, line] of lines.entries()) {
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

export async function listKnowledgeNotes({
  root = repoRoot(),
}: KnowledgeRootOptions = {}): Promise<KnowledgeIndexEntry[]> {
  if (!await pathExists(indexFile(root)))
    return []

  return parseKnowledgeIndex(await readFile(indexFile(root), 'utf-8'))
}

function formatKnowledgeIndexEntry(entry: KnowledgeIndexEntry): string {
  const tags = entry.tags.map(tag => `\`${tag}\``)
  const details = [entry.summary, ...tags].filter(Boolean).join(' ')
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

async function readIndexPreamble(root: string): Promise<string> {
  if (!await pathExists(indexFile(root)))
    return DEFAULT_INDEX_PREAMBLE

  return indexPreamble(await readFile(indexFile(root), 'utf-8'))
}

function sortEntries(entries: KnowledgeIndexEntry[]): KnowledgeIndexEntry[] {
  return [...entries].sort((left, right) => left.path.localeCompare(right.path))
}

async function writeKnowledgeIndex(root: string, entries: KnowledgeIndexEntry[]): Promise<void> {
  const preamble = await readIndexPreamble(root)
  const body = sortEntries(entries).map(formatKnowledgeIndexEntry).join('\n')
  const content = body ? `${preamble}\n\n${body}\n` : `${preamble}\n\n`

  await mkdir(knowledgeDir(root), { recursive: true })
  await writeFile(indexFile(root), content)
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

function firstParagraphSummary(markdown: string): string {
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

function normalizeWhenToRead(value: unknown): string | undefined {
  if (typeof value !== 'string')
    return undefined
  return value.trim().replace(/\s+/gu, ' ') || undefined
}

function readNoteMetadata(markdown: string): { body: string, whenToRead?: string } {
  const lines = markdown.replace(/^\uFEFF/u, '').split(/\r?\n/u)
  const end = lines[0].trimEnd() === '---'
    ? lines.findIndex((line, index) => index > 0 && /^(?:---|\.\.\.)[ \t]*$/u.test(line))
    : -1
  if (end === -1)
    return { body: markdown }

  const document = parseDocument(lines.slice(1, end).join('\n'))
  if (document.errors.length > 0 || (document.contents !== null && !isMap(document.contents)))
    return { body: markdown }

  const whenToRead = normalizeWhenToRead(document.get('when_to_read'))
  return { body: lines.slice(end + 1).join('\n').trimStart(), whenToRead }
}

export async function reindexKnowledge({
  root = repoRoot(),
}: KnowledgeRootOptions = {}): Promise<KnowledgeIndexEntry[]> {
  const existingEntries = await listKnowledgeNotes({ root })
  const existingByPath = new Map(existingEntries.map(entry => [entry.path, entry]))
  const entries: KnowledgeIndexEntry[] = []

  for (const file of await listNoteFiles(notesDir(root))) {
    const path = indexPathForNote(root, file)
    const existing = existingByPath.get(path)
    const { body, whenToRead } = readNoteMetadata(await readFile(file, 'utf-8'))
    entries.push({
      path,
      slug: slugFromIndexPath(path),
      summary: existing?.summary ?? firstParagraphSummary(body),
      tags: existing?.tags ?? [],
      ...(whenToRead && { whenToRead }),
    })
  }

  await writeKnowledgeIndex(root, entries)
  return sortEntries(entries)
}

function assertSafeSlug(slug: string): string {
  const normalized = normalizeIndexPath(slug)
  const segments = normalized.split('/')

  if (
    normalized.length === 0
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

function noteMarkdown(title: string, summary: string, whenToRead?: string): string {
  const frontmatter = whenToRead ? `---\n${stringify({ when_to_read: whenToRead }, { lineWidth: 0 })}---\n\n` : ''
  const body = summary.trim()
  return body ? `${frontmatter}# ${title}\n\n${body}\n` : `${frontmatter}# ${title}\n`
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

  if (await pathExists(notePath))
    throw new Error(`Note already exists: ${path}`)

  await mkdir(dirname(notePath), { recursive: true })
  const normalizedWhenToRead = normalizeWhenToRead(whenToRead)
  await writeFile(notePath, noteMarkdown(title, summary, normalizedWhenToRead), { flag: 'wx' })

  const entry: KnowledgeIndexEntry = {
    path,
    slug: safeSlug,
    summary,
    tags: [...tags],
    ...(normalizedWhenToRead && { whenToRead: normalizedWhenToRead }),
  }
  const existingEntries = (await listKnowledgeNotes({ root })).filter(existing => existing.path !== entry.path)
  await writeKnowledgeIndex(root, [...existingEntries, entry])

  return entry
}
