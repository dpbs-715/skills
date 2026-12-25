import { mkdir, rename, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { parse, stringify } from 'yaml'
import { withFileLock, writeAtomic } from '../atomicFiles.ts'
import { nonempty } from '../integrationContracts.ts'
import { readKnowledgeText } from '../knowledge.ts'
import { containsCredentials, privateDirectory, regularFileExists } from '../privateFiles.ts'
import { listDirectories, pathExists } from '../utils.ts'
import { appendDecision, decisionFile, type Decision } from './decisions.ts'
import { taskCounts } from './discovery.ts'
import { nativeDirectories, type Scope } from './workspace.ts'

const states = ['draft', 'active', 'paused', 'completed', 'cancelled'] as const
const closed = (status: typeof states[number]) => status === 'completed' || status === 'cancelled'

function checkId(id: string) {
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]*$/u.test(id) || Buffer.byteLength(id) > 200)
    throw new Error('Use a short plan ID with letters, digits, underscores or hyphens')
}

async function planDirectories(scope: Scope, create = false) {
  const { directory, productDirectory } = await nativeDirectories(scope, create)
  const changes = await privateDirectory(directory, ['changes'], create)
  return { directory, productDirectory, changes }
}

async function readPlan(changes: string, id: string) {
  checkId(id)
  const path = await privateDirectory(changes, [id], false)
  const file = join(path, 'plan.md')
  if (!await regularFileExists(file)) throw new Error(`No plan.md for ${id}`)
  const parts = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n([\s\S]*)$/.exec(await readKnowledgeText(file))
  if (!parts) throw new Error(`Invalid plan.md: ${id}`)
  const meta = parse(parts[1], { maxAliasCount: 0, prettyErrors: false })
  const status = states.find(name => name === meta?.status)
  if (meta?.id !== id || !status || !Array.isArray(meta.repositories) || !meta.repositories.length
    || meta.repositories.some((key: unknown) => typeof key !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(key))
    || (meta.progress != null && typeof meta.progress !== 'string'))
    throw new Error(`Invalid plan metadata: ${id}`)
  const checklist = join(path, 'tasks.md')
  const separate = await regularFileExists(checklist)
  const tasks = taskCounts(separate ? await readKnowledgeText(checklist) : parts[2])
  return {
    id, path, title: nonempty(meta.title, 'title'), status, repositories: meta.repositories, tasks,
    ...(meta.progress ? { progress: meta.progress } : {}), checklist: separate ? 'tasks.md' : 'plan.md',
  }
}

export async function listPlans(scope: Scope, all: boolean) {
  const { changes } = await planDirectories(scope)
  const plans = [], skipped = []
  for (const id of await listDirectories(changes)) {
    if (id.startsWith('.')) continue
    try {
      const plan = await readPlan(changes, id)
      if (all || !closed(plan.status)) plans.push(plan)
    }
    catch (error) {
      skipped.push({ id, reason: error instanceof Error ? error.message : String(error) })
    }
  }
  return { framework: 'native', plans, skipped }
}

export async function resumePlan(scope: Scope, id: string) {
  const { changes, productDirectory } = await planDirectories(scope)
  const plan = await readPlan(changes, id)
  const documents = ['plan.md']
  if (plan.checklist === 'tasks.md') documents.push(plan.checklist)
  for (const name of ['spec.md', 'verification.md', 'proposal.md', 'research.md', decisionFile]) {
    if (await regularFileExists(join(plan.path, name))) documents.push(name)
  }
  return { ...plan, documents, productDirectory }
}

export async function createPlan(scope: Scope, id: string, title: string) {
  checkId(id)
  nonempty(title, 'title')
  if (containsCredentials(title)) throw new Error('Remove possible credentials from the plan title')
  const { changes, productDirectory } = await planDirectories(scope, true)
  const path = join(changes, id)
  const meta = { id, title, status: 'draft', created: new Date().toISOString(), repositories: [scope.member] }
  await mkdir(path, { mode: 0o700 })
  try { await writeAtomic(join(path, 'plan.md'), '---\n' + stringify(meta) + '---\n\n# ' + title + '\n', null) }
  catch (error) {
    await rmdir(path).catch(() => {}) // Only remove an empty directory created by this call.
    throw error
  }
  return { ...meta, path, productDirectory }
}

// Only appending and moving the same change need to coordinate.
async function withPlan<T>(scope: Scope, id: string, action: (plan: Awaited<ReturnType<typeof readPlan>>, directory: string) => Promise<T>) {
  checkId(id)
  const { changes, directory } = await planDirectories(scope)
  return withFileLock(join(changes, `.${id}.lock`), async () => action(await readPlan(changes, id), directory))
}

export function recordDecision(scope: Scope, id: string, input: Decision) {
  return withPlan(scope, id, async plan => {
    if (closed(plan.status)) throw new Error('Cannot append to a closed plan')
    const path = join(plan.path, decisionFile)
    await appendDecision(path, input)
    return { id, path }
  })
}

export function archivePlan(scope: Scope, id: string) {
  return withPlan(scope, id, async (plan, directory) => {
    if (!closed(plan.status)) throw new Error('Only completed or cancelled plans can be archived')
    if (plan.status === 'completed' && (plan.tasks ? plan.tasks.done < plan.tasks.total : plan.checklist === 'tasks.md'))
      throw new Error('Resolve unfinished or unreadable tasks before archiving')
    const [year, month] = new Date().toISOString().split('-')
    const archive = await privateDirectory(directory, ['archive', year, month], true)
    const path = join(archive, id)
    if (await pathExists(path)) throw new Error(`Archive already exists: ${id}`)
    await rename(plan.path, path)
    return { id, path }
  })
}
