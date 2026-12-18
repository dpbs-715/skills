import { join } from 'node:path'
import { migrateKnowledge } from '../lib/knowledge.ts'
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
  const seen = new Set<string>()
  for (let i = 0; i < args.length; i++) {
    const key = args[i]
    if (seen.has(key)) throw new Error(`Duplicate option: ${key}`)
    seen.add(key)
    if (key === '--read-only') { options.readOnly = true; continue }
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
  return options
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
  const options = filters(command, query ? args.slice(1) : args)
  const entries = await searchVault({ ...options, query })
  if (!entries.length) console.log('No matching knowledge notes.')
  for (const entry of entries) {
    console.log(`${entry.path} — ${entry.title}: ${entry.summary}`)
    if (entry.whenToRead) console.log(`  When to read: ${entry.whenToRead}`)
  }
}
