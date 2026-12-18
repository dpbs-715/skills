import { readdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { withFileLock, writeAtomic } from './atomicFiles.ts'
import { captureRepositories, compareRepositories, digest, handoffScope, type RepositoryState } from './handoffScope.ts'
import { readKnowledgeText } from './knowledge.ts'
import { privateDirectory, regularFileExists } from './privateFiles.ts'
import { pathExists, repoRoot } from './utils.ts'

const retentionMs = 30 * 24 * 60 * 60 * 1000
const taskId = /^[a-z0-9][a-z0-9_-]{0,95}$/
const format = 'skills-handoff-v1'
const sections = { progress: 'Progress', decisions: 'Decisions and constraints', verification: 'Verification', next: 'Next steps and blockers' }

type Header = {
  format: typeof format, project: string, id: string, updatedAt: string, repositories: RepositoryState[]
} & ({ state: 'active' | 'paused' } | { state: 'done', completedAt: string })

type Action = { action: 'list', all?: boolean }
  | { action: 'save', id: string, input: unknown, paused?: boolean, expected?: string }
  | { action: 'resume' | 'continue' | 'done', id?: string }
  | { action: 'delete', id: string, expected: string }

function renderBody(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a handoff summary object')
  const fields = input as Record<string, unknown>
  const keys = ['goal', ...Object.keys(sections)]
  if (Object.keys(fields).some(key => !keys.includes(key))) throw new Error('Unsupported handoff field')
  function field(key: string) {
    const value = fields[key]
    if (typeof value !== 'string' || !value.trim() || value.includes('\0') || (key === 'goal' && /[\r\n]/.test(value)))
      throw new Error(`Invalid or missing handoff field: ${key}`)
    return value.trim()
  }
  const body = [`# ${field('goal')}`, ...Object.entries(sections).map(([key, title]) => `## ${title}\n\n${field(key)}`)].join('\n\n') + '\n'
  if (/-----BEGIN [^\n]*PRIVATE KEY-----|:\/\/[^\s/]+:[^\s/]+@|\b(?:password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+|\bBearer\s+\S+/i.test(body))
    throw new Error('Remove possible credentials from the handoff summary')
  return body
}

function serialize(header: Header, body: string) {
  const data = stringify(header, { lineWidth: 0 })
  // An edited completion record is not eligible for automatic deletion.
  const seal = header.state === 'done' ? `completionDigest: ${digest(data + body)}\n` : ''
  return `---\n${data}${seal}---\n\n${body}`
}

function validRepository(row: RepositoryState) {
  if (typeof row?.key !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(row.key)) return false
  if (row.state !== 'git') return row.state === 'unavailable' || row.state === 'unchecked'
  return [row.branch, row.head, row.checkout, row.signature].every(value => typeof value === 'string' && value.length)
    && [row.staged, row.unstaged, row.untracked, row.conflicts].every(n => Number.isSafeInteger(n) && n >= 0)
}

async function load(path: string, project: string, id: string) {
  if (!await regularFileExists(path)) return
  const text = await readKnowledgeText(path)
  const parts = /^---\n([\s\S]*?)\n---\n\n(# ([^\r\n]+)\n[\s\S]*)$/.exec(text)
  if (!parts) throw new Error(`Not a managed handoff: ${id}`)
  let header: Header
  try { header = parse(parts[1], { maxAliasCount: 0, uniqueKeys: true }) }
  catch { throw new Error(`Invalid handoff metadata: ${id}`) }
  const body = parts[2]
  if (header?.format !== format || header.project !== project || header.id !== id
    || !['active', 'paused', 'done'].includes(header.state) || typeof header.updatedAt !== 'string'
    || !Number.isFinite(Date.parse(header.updatedAt)) || !Array.isArray(header.repositories)
    || !header.repositories.length || !header.repositories.every(validRepository)) throw new Error(`Invalid handoff: ${id}`)
  if (header.state === 'done') {
    const { completionDigest, ...data } = header as Header & { completionDigest?: string }
    if (!completionDigest || header.completedAt !== header.updatedAt || serialize(data, body) !== text)
      throw new Error(`Changed completion record: ${id}`)
  }
  const summary = { id, goal: parts[3], state: header.state, updatedAt: header.updatedAt, revision: digest(text) }
  return { header, body, text, summary }
}

type RecordFile = NonNullable<Awaited<ReturnType<typeof load>>>
async function inventory(dir: string, project: string) {
  const tasks: RecordFile[] = []
  const skipped: string[] = []
  if (await pathExists(dir)) {
    for (const file of (await readdir(dir)).sort()) {
      if (!file.endsWith('.md') || !taskId.test(file.slice(0, -3))) continue
      try {
        const task = await load(join(dir, file), project, file.slice(0, -3))
        if (task) tasks.push(task)
      }
      catch { skipped.push(file) }
    }
  }
  return { tasks, skipped }
}

async function expire(dir: string, project: string, now: number) {
  const expired: string[] = []
  const { tasks, skipped } = await inventory(dir, project)
  for (const { header, text } of tasks) {
    if (header.state !== 'done' || Date.parse(header.completedAt) >= now - retentionMs) continue
    const file = `${header.id}.md`
    const path = join(dir, file)
    try {
      if (await regularFileExists(path) && await readKnowledgeText(path) === text) {
        await unlink(path)
        expired.push(header.id)
      }
      else skipped.push(file)
    }
    catch { skipped.push(file) }
  }
  return { expired, skipped }
}

export async function handoff(request: Action, { cwd, workspace, root = repoRoot(), now = Date.now() }: {
  cwd: string, workspace?: string, root?: string, now?: number
}) {
  const id = request.action === 'list' ? undefined : request.id
  if (id !== undefined && !taskId.test(id)) throw new Error('Use a lowercase task ID with letters, digits, hyphens or underscores')
  const body = request.action === 'save' ? renderBody(request.input) : undefined
  const { project, members } = await handoffScope(cwd, root, workspace)
  const dir = await privateDirectory(root, ['local', 'handoffs', project], request.action === 'save')
  async function perform() {
    let selected = id
    if (!selected) {
      const { tasks, skipped } = await inventory(dir, project)
      const open = tasks.filter(task => task.header.state !== 'done')
      if (request.action === 'list') return { project, tasks: (request.all ? tasks : open).map(t => t.summary), skipped }
      if (open.length !== 1 || skipped.length)
        return { project, status: 'select-task', tasks: open.map(t => t.summary), skipped }
      selected = open[0].header.id
    }
    const path = join(dir, `${selected}.md`)
    const task = await load(path, project, selected)
    const updatedAt = new Date(now).toISOString()
    if (request.action === 'save') {
      if (task?.header.state === 'done') throw new Error('Task is completed; use a new task ID')
      if (task?.summary.revision !== request.expected) throw new Error('Task exists or changed; read it and pass its current --expected revision')
      const repositories = await captureRepositories(members)
      const header: Header = { format, project, id: selected, updatedAt, repositories, state: request.paused ? 'paused' : 'active' }
      await writeAtomic(path, serialize(header, body!), task?.text ?? null)
    }
    else {
      if (!task) throw new Error(`No handoff named ${selected} in ${project}`)
      if (request.action === 'delete') {
        if (request.expected !== task.summary.revision) throw new Error('Task changed; check the current revision before deletion')
        await unlink(path)
        return { project, deleted: selected }
      }
      if (request.action === 'resume' || request.action === 'continue') {
        if (request.action === 'continue' && task.header.state === 'done') throw new Error('Completed tasks are read-only; use resume to inspect')
        const repositories = compareRepositories(task.header.repositories, await captureRepositories(members))
        return { project, mode: request.action, ...task.summary, body: task.body, repositories }
      }
      if (request.action !== 'done') throw new Error('Expected a handoff action')
      if (task.header.state === 'done') return { project, ...task.summary, status: 'already-done' }
      const header: Header = { ...task.header, state: 'done', updatedAt, completedAt: updatedAt }
      await writeAtomic(path, serialize(header, task.body), task.text)
    }
    const saved = await load(path, project, selected)
    if (!saved) throw new Error('Handoff write could not be verified; inspect the task before retrying')
    const cleanup = await expire(dir, project, now).catch(() => ({ warning: 'Handoff saved; expiry check failed' }))
    return { project, path, ...saved.summary, repositories: saved.header.repositories, ...cleanup }
  }
  const writes = request.action === 'save' || request.action === 'done' || request.action === 'delete'
  return writes && await pathExists(dir) ? withFileLock(join(dir, '.write.lock'), perform) : perform()
}
