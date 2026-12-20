import { isMap, parseDocument, stringify } from 'yaml'

interface Metadata {
  title?: string
  aliases?: readonly string[]
  sources?: readonly string[]
  summary?: string
  decisionSummary?: string
  tags?: readonly string[]
  whenToRead?: string
}

export function singleLine(text: string): string {
  return text.replace(/[\r\n]+/gu, ' ').trim()
}

export function validateTags(tags: unknown, path: string): asserts tags is string[] {
  if (!Array.isArray(tags) || tags.some(tag => typeof tag !== 'string' || !tag.trim() || /[`\r\n]/u.test(tag)))
    throw new Error(`${path}: expected a list of non-empty, single-line tags without backticks.`)
}

function frontmatter(markdown: string, path: string) {
  const start = /^\uFEFF?---[ \t]*\r?\n/u.exec(markdown)
  if (!start) return
  const rest = markdown.slice(start[0].length)
  const end = /^(?:---|\.\.\.)[ \t]*\r?$/mu.exec(rest)
  if (!end) throw new Error(`${path}: unterminated note frontmatter`)
  const document = parseDocument(rest.slice(0, end.index))
  if (document.errors.length || (document.contents !== null && !isMap(document.contents)))
    throw new Error(`${path}: invalid note frontmatter`)
  return { document, offset: start[0].length, body: rest.slice(end.index + end[0].length).trimStart() }
}

export function readNoteMetadata(markdown: string, path: string): Metadata & { body: string } {
  const parsed = frontmatter(markdown, path)
  if (!parsed) return { body: markdown }
  const { title, aliases, sources, summary, tags, when_to_read: scene, decision_summary: shareable } = parsed.document.toJS() ?? {}
  const strings = (value: unknown) => (Array.isArray(value) ? value : [value])
    .filter((item): item is string => typeof item === 'string').map(singleLine).filter(Boolean)
  if (summary !== undefined && typeof summary !== 'string') throw new Error(`${path}: expected a text summary`)
  if (tags !== undefined) validateTags(tags, path)
  if (scene !== undefined && typeof scene !== 'string') throw new Error(`${path}: expected text in when_to_read`)
  return {
    body: parsed.body,
    title: typeof title === 'string' ? singleLine(title) : undefined,
    aliases: strings(aliases), sources: strings(sources),
    summary: summary === undefined ? undefined : singleLine(summary), tags,
    decisionSummary: typeof shareable === 'string' ? shareable.trim() || undefined : undefined,
    whenToRead: scene?.trim().replace(/\s+/gu, ' ') || undefined,
  }
}

/** Prepend only missing fields; do not reserialize handwritten properties, comments or body. */
export function addNoteMetadata(markdown: string, fields: Metadata): string {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n'
  const properties = { title: fields.title, summary: fields.summary, tags: fields.tags, aliases: fields.aliases, sources: fields.sources, when_to_read: fields.whenToRead }
  const parsed = frontmatter(markdown, 'note')
  const map = parsed?.document.contents
  if (parsed && isMap(map) && map.flow && map.range) {
    const insert = parsed.offset + map.range[0] + 1
    const additions = JSON.stringify(properties).slice(1, -1)
    return markdown.slice(0, insert) + additions + (map.items.length ? ', ' : '') + markdown.slice(insert)
  }
  const header = stringify(properties, { lineWidth: 0 }).replaceAll('\n', eol)
  if (parsed) return markdown.slice(0, parsed.offset) + header + markdown.slice(parsed.offset)
  const bom = markdown.startsWith('\uFEFF') ? '\uFEFF' : ''
  return `${bom}---${eol}${header}---${eol}${eol}${markdown.slice(bom.length)}`
}
