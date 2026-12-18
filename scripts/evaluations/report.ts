import { randomInt } from 'node:crypto'
import { join } from 'node:path'
import { writeAtomic } from '../lib/atomicFiles.ts'
import type { evidence, grade } from './evidence.ts'
import { reportFormat } from './storage.ts'

export type Side = 'base' | 'candidate'
type Result = ReturnType<typeof evidence> & ReturnType<typeof grade> & { digest: string }

export function pairReport(name: string, trial: number, prompt: string, assertions: string[], results: Record<Side, Result>) {
  const first: Side = randomInt(2) ? 'candidate' : 'base'
  const second = first === 'base' ? 'candidate' : 'base'
  const rows = ([first, second] as const).map((side, index) => {
    const { verdict, problems, operations, reads, rejected, effects, digest, turns, usage, calls } = results[side]
    return { name, trial, side, label: index ? 'B' : 'A', verdict, problems, operations, reads, rejected, effects, digest, turns, usage, toolCalls: calls.length }
  })
  // Whitelist review fields: no provider, side, run IDs, scores or fingerprints.
  const anonymous = ({ answer, calls }: Result) => ({
    answer,
    calls: calls.map(({ tool, input, turn, ok, exitCode, message }) => ({ tool, input, turn, ok, exitCode, message })),
  })
  return { rows, blind: { prompt, assertions, A: anonymous(results[first]), B: anonymous(results[second]) } }
}

type Pair = ReturnType<typeof pairReport>
function totals(rows: Pair['rows']) {
  const pass = rows.filter(row => row.verdict === 'pass').length
  const fail = rows.filter(row => row.verdict === 'fail').length
  const manual = rows.length - pass - fail
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  for (const row of rows) {
    if (!row.usage) continue
    for (const key of ['input', 'output', 'cacheRead', 'cacheWrite'] as const) usage[key] += row.usage[key]
  }
  return {
    pass, fail, manual, passRate: pass + fail ? pass / (pass + fail) : null,
    toolCalls: rows.reduce((sum, row) => sum + row.toolCalls, 0),
    usage: rows.every(row => row.usage) ? usage : null,
  }
}

export async function publishReport(out: string, model: string, sha: string, pairs: Pair[]) {
  const summary = pairs.flatMap(pair => pair.rows)
  const stats = {
    base: totals(summary.filter(row => row.side === 'base')),
    candidate: totals(summary.filter(row => row.side === 'candidate')),
  }
  const publish = (name: string, value: unknown) => writeAtomic(join(out, name), JSON.stringify(value, null, 2), null)
  await publish('blind.json', pairs.map(pair => pair.blind))
  await publish('summary.json', { format: reportFormat, model, sha, summary, stats })
  return stats
}
