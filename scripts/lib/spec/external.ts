import { readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { readKnowledgeText } from '../knowledge.ts'
import { regularFileExists } from '../privateFiles.ts'
import { listDirectories } from '../utils.ts'
import { directoryExists, externalPlans, taskCounts } from './discovery.ts'

type External = keyof typeof externalPlans

async function inventory(root: string, framework: External) {
  const relative = externalPlans[framework]
  if (!await directoryExists(root, relative)) return []
  const directory = join(root, relative)
  const plans = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const { name } = entry
    if (name.startsWith('.')) continue
    const path = join(directory, name)
    if (framework === 'superpowers') {
      if (entry.isFile() && name.endsWith('.md') && name.toLowerCase() !== 'readme.md')
        plans.push({ id: name.slice(0, -3), path })
    }
    else if (entry.isDirectory() && !(framework === 'openspec' && name === 'archive')) {
      plans.push({ id: name, path })
    }
  }
  return plans.sort((a, b) => a.id.localeCompare(b.id))
}

async function ledgerFor(root: string, id: string, plan: string) {
  if (!await directoryExists(root, '.superpowers/sdd')) return
  const base = join(root, '.superpowers/sdd')
  for (const name of await listDirectories(base)) {
    if (name !== id && name !== id + '-plans' && !name.startsWith(id + '-plans-')) continue
    const marker = join(base, name, 'plan-path')
    if (await regularFileExists(marker)) {
      if (resolve(root, (await readKnowledgeText(marker)).trim()) !== plan) continue
    }
    else if (name !== id) continue
    const path = join(base, name, 'progress.md')
    if (!await regularFileExists(path)) continue
    const owner = /^# SDD ledger — plan: (.+)$/m.exec((await readKnowledgeText(path)).split('\n', 1)[0])?.[1]
    if (owner && resolve(root, owner.trim()) === plan) return path
  }
}

// Return source paths for selective reading. Third-party status semantics stay with the adapter.
export async function readExternal(root: string, framework: External, id?: string) {
  const plans = await inventory(root, framework)
  if (id === undefined) return { framework, plans }
  const plan = plans.find(candidate => candidate.id === id)
  if (!plan) throw new Error(`Unknown ${framework} plan: ${id}`)
  const { path } = plan
  const documents: string[] = [], context: string[] = []
  let tasks = null
  if (framework === 'superpowers') {
    if (!await regularFileExists(path)) throw new Error('Missing Superpowers plan')
    documents.push(path)
    const ledger = await ledgerFor(root, id, path)
    if (ledger) documents.push(ledger)
    if (await directoryExists(root, 'docs/superpowers/specs')) context.push(join(root, 'docs/superpowers/specs'))
  }
  else {
    const names = framework === 'openspec' ? ['proposal', 'design', 'tasks'] : ['spec', 'plan', 'tasks', 'research']
    for (const name of names) {
      const file = join(path, name + '.md')
      if (!await regularFileExists(file)) continue
      documents.push(file)
      if (name === 'tasks') tasks = taskCounts(await readKnowledgeText(file))
    }
    if (framework === 'openspec') {
      const config = join(root, 'openspec/config.yaml')
      if (await regularFileExists(config)) context.push(config)
      if (await directoryExists(root, 'openspec/specs')) context.push(join(root, 'openspec/specs'))
      if (await directoryExists(path, 'specs')) documents.push(join(path, 'specs'))
    }
    else if (await directoryExists(root, '.specify/memory')) {
      const file = join(root, '.specify/memory/constitution.md')
      if (await regularFileExists(file)) context.push(file)
    }
  }
  return { framework, ...plan, documents, context, tasks, status: null }
}
