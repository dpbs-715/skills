import { readFile, realpath } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { localSkillSources } from '../../meta.template.ts'
import { validateSkillEvaluations } from '../lib/skillEvaluations.ts'
import { recoveryCases } from './recovery.ts'
import { routingCases } from './routing.ts'

const builtIn = [
  'engineering:1', 'engineering:3', 'engineering:4', 'commit:1', 'commit:2', 'commit:3',
  'submit:1', 'submit:8', 'submit:9', 'submit:10', 'submit:11', 'submit:20', 'submit:23', 'submit:24',
  ...Object.keys(recoveryCases), ...routingCases, 'create-pr:5', 'review-pr:2', 'trigger:positive', 'trigger:negative',
]
const generic = /^(text|trigger):([a-z0-9-]+):(0|[1-9][0-9]*)$/
export const caseHelp = `${builtIn.join(', ')}, text:<registered name>:<id>, trigger:<skill>:<1-based index>`

export interface Probe {
  name: string
  mode: 'workflow' | 'routing' | 'trigger' | 'text'
  entry: string
  prompt: string
  assertions: string[]
  inputs: Record<string, string>
  trigger?: boolean
}

// Only shared repository sources. The private knowledge index and overrides
// are never inputs to a hosted model.
export async function loadProbe(root: string, name: string): Promise<Probe> {
  const match = generic.exec(name)
  if (!match && !builtIn.includes(name)) throw new Error(`Unknown case: ${name}. Cases: ${caseHelp}`)
  const [kind, suffix] = name.split(':')
  const skill = match?.[2] ?? (kind === 'trigger' ? 'submit' : kind === 'engineering' ? 'engineering-rules' : kind)
  const source = localSkillSources.find(item => item.name === skill)
  if (!source || (source.kind === 'document' && !source.source.startsWith('rules/')) || (kind === 'trigger' && source.kind !== 'directory'))
    throw new Error(`Unsupported evaluation source: ${skill}`)
  const entry = source.kind === 'directory' ? `${source.path}/SKILL.md` : source.source
  const mode = match ? (kind === 'trigger' ? 'trigger' : 'text') : routingCases.includes(name) ? 'routing' : 'workflow'
  const dir = join(root, dirname(entry))
  const id = Number(match?.[3] ?? suffix)
  const issues = await validateSkillEvaluations(dir, skill)
  if (issues.length) throw new Error(`${name}: ${issues[0].message}`)
  if (kind === 'trigger') {
    const items: { query: string, should_trigger: boolean }[] = JSON.parse(await readFile(join(dir, 'evals/trigger-evals.json'), 'utf8'))
    const item = match ? items[id - 1] : items.find(row => row.should_trigger === (suffix === 'positive'))
    if (!item) throw new Error(`Missing trigger case: ${name}`)
    return { name, mode, entry, prompt: item.query, inputs: {}, trigger: item.should_trigger, assertions: [`${skill} should trigger: ${item.should_trigger}`] }
  }
  const suite = JSON.parse(await readFile(join(dir, 'evals/evals.json'), 'utf8'))
  const item = suite.evals.find((row: { id: number }) => row.id === id)
  if (!item || (item.files.length && kind !== 'text')) throw new Error(`Unsupported case: ${name}`)
  const inputs: Record<string, string> = {}
  for (const relative of item.files) {
    const path = resolve(dir, relative)
    if (await realpath(path) !== path) throw new Error(`Refusing linked input: ${relative}`)
    inputs[`input/${relative.replace(/^evals\//, '')}`] = await readFile(path, 'utf8')
  }
  return { name, mode, entry, prompt: item.prompt, assertions: item.assertions?.length ? item.assertions : [item.expected_output], inputs }
}
