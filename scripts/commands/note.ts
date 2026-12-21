import { join } from 'node:path'
import { migrateKnowledge } from '../lib/knowledge.ts'
import { searchWithDecision, type DecisionMode } from '../lib/knowledgeDecision.ts'
import { addVaultNote, searchVault, type VaultQuery } from '../lib/vault.ts'
import { pathExists, repoRoot } from '../lib/utils.ts'

function value(args: string[], index: number, option: string) {
  const text = args[index]
  if (!text?.trim() || text.startsWith('--')) throw new Error(`${option} requires a value`)
  return text
}

function addArgs([slug, ...args]: string[]) {
  if (!slug || slug.startsWith('-')) throw new Error('note add requires a slug')
  const options: Parameters<typeof addVaultNote>[0] = { slug, tags: [] }
  for (let i = 0; i < args.length; i++) {
    const key = args[i]
    if (!['--title', '--summary', '--tag', '--alias', '--source', '--when-to-read'].includes(key))
      throw new Error(`Unknown argument for note add: ${key}`)
    const text = value(args, ++i, key)
    if (key === '--tag') options.tags.push(text)
    if (key === '--alias') (options.aliases ??= []).push(text)
    if (key === '--source') (options.sources ??= []).push(text)
    if (key === '--summary') options.summary = text
    if (key === '--title') options.title = text
    if (key === '--when-to-read') options.whenToRead = text
  }
  return options
}

function filters(command: string, args: string[]) {
  const options: VaultQuery = {}
  let decision: DecisionMode | undefined
  let budget: string | undefined
  const seen = new Set<string>()
  for (let i = 0; i < args.length; i++) {
    const key = args[i]
    if (command === 'list' && key === '--source') {
      (options.sources ??= []).push(value(args, ++i, key))
      continue
    }
    if (seen.has(key)) throw new Error(`Duplicate option: ${key}`)
    seen.add(key)
    if (key === '--read-only') { options.readOnly = true; continue }
    if (command === 'search' && (key === '--decision-preview' || key === '--decision-execute')) {
      if (decision) throw new Error('Choose one Decision mode')
      decision = key === '--decision-preview' ? { action: 'preview' }
        : { action: 'execute', plan: value(args, ++i, key), maxRequests: 0 }
      continue
    }
    if (command === 'search' && key === '--max-requests') { budget = value(args, ++i, key); continue }
    if (!['--scope', '--project', '--category', '--tag'].includes(key)) throw new Error(`Unknown argument for note ${command}: ${key}`)
    const text = value(args, ++i, key)
    if (key === '--scope') {
      if (text !== 'context' && text !== 'personal' && text !== 'life') throw new Error('Expected scope personal, context or life')
      options.scope = text
    }
    if (key === '--project') options.project = text
    if (key === '--category') options.category = text
    if (key === '--tag') options.tag = text
  }
  if (decision?.action === 'execute') {
    if (!/^[a-f0-9]{64}$/.test(decision.plan) || !budget || !/^[1-9]\d*$/.test(budget) || !Number.isSafeInteger(Number(budget)))
      throw new Error('Use --decision-execute <preview hash> --max-requests <positive integer>')
    decision.maxRequests = Number(budget)
  }
  else if (budget) throw new Error('--max-requests requires --decision-execute')
  return { options, decision }
}

function printEntries(entries: Awaited<ReturnType<typeof searchVault>>) {
  for (const entry of entries) {
    console.log(`${entry.path} — ${entry.title}: ${entry.summary}`)
    if (entry.whenToRead) console.log(`  When to read: ${entry.whenToRead}`)
  }
}

function printDecision(result: Awaited<ReturnType<typeof searchWithDecision>>) {
  console.log(`Local keyword matches: ${result.local.length}`)
  printEntries(result.local)
  if (result.status === 'preview') {
    console.log(`Offline Decision preview: ${result.target.provider}/${result.target.model}, candidates: ${result.review.summaries.length}, judgments: ${result.judgmentCount}, requests: ${result.count}, no retries.`)
    console.log(`Auto batch size: up to ${result.batchSize}, concurrency: ${result.workers} of ${result.concurrency}, estimated input tokens: ${result.estimatedTokens}.`)
    console.log('Private review only. Each batch shares the query. Each question includes one summary. Execution may incur charges.')
    console.log(JSON.stringify(result.review))
    console.log(`Plan: ${result.plan}`)
  }
  else if (result.status === 'complete') {
    console.log(`Decision requests: ${result.attempts}, input tokens: ${result.inputTokens ?? 'unknown'}`)
    if (!result.accepted.length && !result.uncertain.length)
      console.log('Decision: no relevant candidates in the approved set.')
    if (result.accepted.length) { console.log('Decision matches:'); printEntries(result.accepted) }
    if (result.uncertain.length) { console.log('Decision uncertain:'); printEntries(result.uncertain) }
  }
  else console.log(`Decision ${result.status}: ${result.reason}.`)
}

export async function run([command, ...args]: string[]): Promise<void> {
  if (command === 'migrate') {
    if (args.length && (args.length !== 1 || args[0] !== '--write')) throw new Error('Usage: note migrate [--write]')
    const { plan, backup } = await migrateKnowledge({ write: args.length > 0 })
    for (const { path, fields } of plan) console.log(`${path}: ${JSON.stringify(fields)}`)
    console.log(`${args.length ? 'Updated' : 'Preview only:'} ${plan.length} legacy note(s).`)
    if (backup) console.log(`Originals: ${backup}`)
    return
  }
  if (command === 'add') {
    console.log(`Added: ${await addVaultNote(addArgs(args))}`)
    return
  }
  if (command === 'reindex' && !args.length) {
    const entries = await searchVault({ rebuild: true })
    console.log(`Indexed ${entries.length} note(s).`)
    if (await pathExists(join(repoRoot(), 'knowledge/notes'))) console.warn('Legacy notes/ found. See docs/maintenance.md before moving notes.')
    return
  }
  if (command !== 'list' && command !== 'search') throw new Error('Usage: note list | search <query> | add <slug> | reindex | migrate [--write]')
  const query = command === 'search' ? value(args, 0, 'note search') : undefined
  const { options, decision } = filters(command, query ? args.slice(1) : args)
  if (query && decision) return printDecision(await searchWithDecision({ ...options, query }, decision))
  const entries = await searchVault({ ...options, query })
  if (!entries.length) console.log('No matching knowledge notes.')
  printEntries(entries)
}
