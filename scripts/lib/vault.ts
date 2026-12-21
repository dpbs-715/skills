import { lstat, readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { withFileLock, writeAtomic } from './atomicFiles.ts'
import { assertSafeSlug, firstParagraphSummary, readKnowledgeText } from './knowledge.ts'
import { addNoteMetadata, readNoteMetadata, singleLine, validateTags } from './knowledgeMetadata.ts'
import { privateDirectory, regularFileExists } from './privateFiles.ts'
import { assertOwnedDirectory, pathExists, repoRoot } from './utils.ts'
import { navigationPath, refreshNavigation } from './vaultNavigation.ts'

export interface VaultNote {
  path: string
  title: string
  summary: string
  decisionSummary?: string
  tags: readonly string[]
  aliases: readonly string[]
  sources: readonly string[]
  whenToRead?: string
  body: string
  modified: number
  fingerprint: string
}

export interface VaultQuery {
  root?: string
  query?: string
  scope?: 'context' | 'personal' | 'life'
  project?: string
  sources?: string[]
  category?: string
  tag?: string
  readOnly?: boolean
  rebuild?: boolean
}

const cacheVersion = 1
function cachedNotes(raw: string | null) {
  const cached = new Map<string, VaultNote>()
  if (!raw) return cached
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.version !== cacheVersion || !Array.isArray(parsed.notes)) return cached
    for (const n of parsed.notes) {
      if (typeof n?.path === 'string' && typeof n.body === 'string' && typeof n.title === 'string'
        && typeof n.summary === 'string' && Array.isArray(n.tags) && Array.isArray(n.aliases) && Array.isArray(n.sources))
        cached.set(n.path, n)
    }
  }
  catch { /* The vault, not its disposable cache, owns the content. */ }
  return cached
}

async function scan(vault: string, { scope, category, project }: VaultQuery, cached?: Map<string, VaultNote>) {
  await assertOwnedDirectory(vault)
  const notes: VaultNote[] = []
  const directories = new Set<string>()
  // Match directory entries before descent. Never join a user-supplied filter to the vault path.
  async function visit(dir: string, [required, ...rest]: string[] = []) {
    const folder = join(vault, dir)
    await assertOwnedDirectory(folder)
    if (!await pathExists(folder)) return
    directories.add(dir)
    for (const name of (await readdir(folder)).sort()) {
      if (name.startsWith('.') || (required && name !== required)) continue
      const path = `${dir}/${name}`
      if (scope !== 'life' && path.toLowerCase() === 'personal/life') continue
      const file = join(vault, path)
      const info = await lstat(file)
      if (info.isDirectory()) { await visit(path, rest); continue }
      if (required || !info.isFile() || info.nlink !== 1 || !/\.md$/i.test(name) || navigationPath(path)) continue
      const fingerprint = `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`
      const previous = cached?.get(path)
      if (previous?.fingerprint === fingerprint) { notes.push(previous); continue }
      const raw = await readKnowledgeText(file)
      const { title, aliases, tags, summary, sources, whenToRead, body, decisionSummary } = readNoteMetadata(raw, path)
      notes.push({ path, title: title || /^#\s+(.+)$/m.exec(body)?.[1]?.trim() || basename(name, '.md'),
        aliases: aliases ?? [], tags: tags ?? [], sources: sources ?? [], summary: summary ?? firstParagraphSummary(body),
        whenToRead, body, fingerprint, modified: info.mtimeMs, decisionSummary })
    }
  }
  if (scope === 'life') {
    await assertOwnedDirectory(join(vault, 'personal'))
    if (!category || category === 'life') await visit('personal/life')
  }
  else if (project) {
    if (!category || category === 'projects') await visit('context', ['projects', project])
  }
  else {
    const filter = category ? [category] : []
    if (!scope || scope === 'personal') await visit('personal', filter)
    if (!scope || scope === 'context') await visit('context', filter)
  }
  return { notes, directories }
}

async function refresh(root: string, options: Pick<VaultQuery, 'readOnly' | 'rebuild'>) {
  const vault = join(root, 'knowledge')
  const dir = await privateDirectory(root, ['local', 'knowledge'], !options.readOnly)
  const file = join(dir, 'index.json')
  const original = await regularFileExists(file) ? await readKnowledgeText(file) : null
  const { notes, directories } = await scan(vault, {}, cachedNotes(options.rebuild ? null : original))
  if (!options.readOnly) {
    const next = JSON.stringify({ version: cacheVersion, notes }) + '\n'
    if (original !== next || options.rebuild) {
      if (directories.size || await pathExists(join(vault, '首页.md'))) await refreshNavigation(vault, notes, directories)
      if (original !== next) await writeAtomic(file, next, original)
    }
  }
  return notes
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
function score(note: VaultNote, terms: string[]) {
  if (!terms.length) return 1
  const fields = [
    [note.title, ...note.aliases], [note.path, ...note.tags], [note.summary, note.whenToRead ?? ''], [note.body],
  ].map(group => group.map(normalize))
  let total = 0
  for (const term of terms) {
    const rank = fields.findIndex(group => group.some(field => field.includes(term)))
    if (rank < 0) return 0
    total += fields.length - rank + Number(fields[0].includes(term))
  }
  return total
}

async function withVaultLock<T>(root: string, action: () => Promise<T>) {
  const dir = await privateDirectory(root, ['local', 'knowledge'], true)
  return withFileLock(join(dir, 'index.lock'), action)
}

async function selectNotes(options: VaultQuery) {
  const root = options.root ?? repoRoot()
  if (options.sources && !options.project) throw new Error('--source requires --project <id>')
  if (options.project && (options.scope && options.scope !== 'context' || !/^[a-z0-9][a-z0-9_-]*$/.test(options.project)))
    throw new Error('Expected a context project identifier')
  // A scoped scan must neither read the shared full-text index nor replace it with a partial result.
  let notes: VaultNote[]
  if (options.scope || options.project || options.category)
    notes = (await scan(join(root, 'knowledge'), options)).notes
  else if (options.readOnly) notes = await refresh(root, options)
  else notes = await withVaultLock(root, () => refresh(root, options))
  const sources = options.sources && new Set(options.sources.map(singleLine))
  return notes.filter(note => (!options.tag || note.tags.includes(options.tag))
    && (!sources || note.sources.some(source => sources.has(source))))
}

function entry({ path, title, summary, tags, aliases, whenToRead }: VaultNote) {
  return { path, title, summary, tags, aliases, whenToRead }
}

function keywordMatches(notes: VaultNote[], query = '') {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  return notes
    .map(note => ({ note, score: score(note, terms) })).filter(row => row.score)
    .sort((a, b) => b.score - a.score || a.note.path.localeCompare(b.note.path))
    .map(({ note }) => entry(note))
}

export async function searchVault(options: VaultQuery = {}) {
  return keywordMatches(await selectNotes(options), options.query)
}

// Keep both result sets on one scoped snapshot. A keyword miss must not empty the candidate pool.
export async function prepareDecisionSearch(options: VaultQuery & { query: string }) {
  if (options.scope === 'life' || (!options.project && options.scope !== 'personal'
    && !(options.scope === 'context' && options.category === 'infrastructure')))
    throw new Error('Decision search requires --project <id>, --scope personal or --scope context --category infrastructure')
  const notes = await selectNotes({ ...options, readOnly: true })
  const local = keywordMatches(notes, options.query)
  const exact = local.length === 1 && [local[0].title, ...local[0].aliases]
    .some(name => normalize(name) === normalize(options.query.trim()))
  const candidates = notes.flatMap(note => note.decisionSummary
    ? [{ entry: entry(note), summary: note.decisionSummary }] : [])
  return { local, exact, candidates }
}

export async function addVaultNote(options: {
  root?: string, slug: string, title?: string, summary?: string, tags: string[], aliases?: string[], sources?: string[], whenToRead?: string
}) {
  const root = options.root ?? repoRoot()
  const slug = assertSafeSlug(options.slug)
  const parts = slug.split('/')
  const leaf = parts.pop()!
  const path = `${slug}.md`
  if (!['context', 'personal'].includes(parts[0]) || /[\0:]/.test(slug) || navigationPath(path) || /\.md$/i.test(leaf))
    throw new Error('Use a note path under personal/ or context/ without the .md extension; navigation pages are reserved')
  validateTags(options.tags, path)
  const title = singleLine(options.title ?? leaf)
  const summary = singleLine(options.summary ?? '')
  if (parts[0] === 'context' && (!summary || !options.tags.length || !options.sources?.some(s => s.trim())))
    throw new Error('Context notes require --summary, --tag and --source')
  return withVaultLock(root, async () => {
    const folder = await privateDirectory(root, ['knowledge', ...parts], true)
    const file = join(folder, `${leaf}.md`)
    if (await pathExists(file)) throw new Error(`Note already exists: ${path}`)
    const text = addNoteMetadata(`# ${title}\n${summary ? `\n${summary}\n` : ''}`, {
      title, summary, tags: options.tags, aliases: options.aliases, sources: options.sources, whenToRead: options.whenToRead,
    })
    await writeAtomic(file, text, null)
    if (parts[0] !== 'personal' || parts[1]?.toLowerCase() !== 'life') {
      try { await refresh(root, {}) }
      catch (error) { throw new Error(`Saved ${path}; repair the index with note reindex: ${error}`, { cause: error }) }
    }
    return path
  })
}
