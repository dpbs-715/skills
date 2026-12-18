import { text } from 'node:stream/consumers'
import { handoff } from '../lib/handoffs.ts'

const usage = 'Usage: handoff save <id> --input - [--expected <revision>] [--paused] | list [--all] | resume|continue|done [id] | delete <id> --expected <revision> --yes. All accept --cwd <path> and --workspace <name>.'

export async function run([action, ...args]: string[]) {
  const id = args[0] && !args[0].startsWith('-') ? args.shift() : undefined
  const options = new Map<string, string>()
  const flags = new Set(['--paused', '--all', '--yes'])
  while (args.length) {
    const key = args.shift()!
    const value = flags.has(key) ? 'true' : args.shift()
    if (!value || value.startsWith('--') || options.has(key)) throw new Error(usage)
    options.set(key, value)
  }
  const allowed = action === 'save' ? ['--input', '--expected', '--paused']
    : action === 'list' ? ['--all'] : action === 'delete' ? ['--expected', '--yes'] : []
  if ([...options.keys()].some(key => !['--cwd', '--workspace', ...allowed].includes(key))) throw new Error(usage)
  const scope = { cwd: options.get('--cwd') ?? process.cwd(), workspace: options.get('--workspace') }
  const expected = options.get('--expected')
  if (expected && !/^[a-f0-9]{64}$/.test(expected)) throw new Error(usage)
  const print = (value: unknown) => console.log(JSON.stringify(value, null, 2))
  if (action === 'list' && !id) return print(await handoff({ action, all: options.has('--all') }, scope))
  if (action === 'save' && id && options.get('--input') === '-') {
    let input: unknown
    try { input = JSON.parse(await text(process.stdin)) }
    catch { throw new Error('Expected a JSON handoff summary on stdin; contents omitted') }
    return print(await handoff({ action, id, input, expected, paused: options.has('--paused') }, scope))
  }
  if (action === 'resume' || action === 'continue' || action === 'done') return print(await handoff({ action, id }, scope))
  if (action === 'delete' && id && expected && options.has('--yes')) return print(await handoff({ action, id, expected }, scope))
  throw new Error(usage)
}
