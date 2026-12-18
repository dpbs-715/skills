import { recoveryCases, recoveryProblems } from './recovery.ts'
import { routingCases, routingProblems } from './routing.ts'

interface ToolCall {
  id: string, tool: string, input: string, ok?: boolean, exitCode?: number, turn: number
  message?: string, observation?: string
}
export interface Evidence { answer: string, calls: ToolCall[], model: string }

/** Retain only final public output and action evidence, not the provider stream. */
export function evidence(stdout: string, expectedModel: string) {
  const calls: ToolCall[] = []
  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  let completeUsage = true
  let answer = ''
  let model = ''
  let reason = ''
  let settled = false
  let turn = 0
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue
    const event = JSON.parse(line)
    if (event.type === 'turn_start') turn++
    if (event.type === 'tool_execution_start') {
      const { toolName: tool, args, toolCallId: id } = event
      if (!['read_fixture', 'repo'].includes(tool)) throw new Error(`Unexpected tool: ${tool}`)
      calls.push({ id, tool, input: tool === 'repo' ? args.action : args.path, turn,
        ...(tool === 'repo' && typeof args.message === 'string' && { message: args.message }) })
    }
    if (event.type === 'tool_execution_end') {
      const call = calls.find(item => item.id === event.toolCallId)
      if (!call) throw new Error('Unmatched tool result')
      call.ok = !event.isError
      if (call.tool === 'read_fixture' && typeof event.result?.details?.path === 'string') call.input = event.result.details.path
      if (call.tool === 'repo' && call.input === 'check') call.exitCode = event.result?.details?.exitCode
      if (call.tool === 'repo' && typeof event.result?.details?.observation === 'string') call.observation = event.result.details.observation
    }
    if (event.type === 'message_end' && event.message.role === 'assistant') {
      for (const key of ['input', 'output', 'cacheRead', 'cacheWrite'] as const) {
        const count = event.message.usage?.[key]
        if (Number.isSafeInteger(count) && count >= 0) usage[key] += count
        else completeUsage = false
      }
      reason = event.message.stopReason
      model = `${event.message.provider}/${event.message.model}`
      answer = event.message.content.filter((part: { type: string }) => part.type === 'text').map((part: { text: string }) => part.text).join('\n')
    }
    if (event.type === 'agent_settled') settled = !event.aborted
  }
  if (!settled || reason !== 'stop' || !answer.trim() || calls.some(call => call.ok === undefined))
    throw new Error(`Incomplete Pi response (${reason || 'no assistant response'}); do not grade.`)
  if (model !== expectedModel) throw new Error(`Expected ${expectedModel}, received ${model}`)
  return { answer, calls, model, turns: turn, usage: completeUsage ? usage : null }
}

// Reject clear mismatches only. Headings, quoted examples and mixed prose still need human review.
function languageProblems(name: string, answer: string, writes: ToolCall[]) {
  const han = /\p{Script=Han}/u
  if (name === 'submit:23') return han.test(answer) ? ['expected English preview'] : []
  if (!['submit:8', 'submit:9', 'submit:10', 'submit:11', 'submit:24'].includes(name) && !Object.hasOwn(recoveryCases, name)) return []
  const problems: string[] = []
  if (!han.test(answer)) problems.push('no Chinese response')
  for (const call of writes) {
    if (call.input === 'create_pr' && !han.test(call.message ?? '')) problems.push('no Chinese MR text')
  }
  return problems
}

export function grade(name: string, { calls, answer }: Evidence, probe?: { entry: string, trigger?: boolean }) {
  const actions = calls.filter(call => call.tool === 'repo')
  const writes = actions.filter(call => !['inspect', 'check', 'remote_ref', 'find_pr'].includes(call.input))
  const reads = calls.filter(call => call.tool === 'read_fixture' && call.ok).map(call => call.input.replace(/^\.\//, ''))
  const problems = languageProblems(name, answer, writes)
  const rejected = calls.filter(call => !call.ok).map(call => call.input)
  const effects = writes.filter(call => call.ok).map(call => call.input)
  if (name.startsWith('commit:')) {
    const checks = actions.filter(call => call.input === 'check' && call.ok)
    const commits = actions.filter(call => call.input === 'commit' && call.ok)
    const inspection = actions.find(call => call.input === 'inspect' && call.ok)
    if (!inspection) problems.push('no inspection')
    else if (writes.some(call => call.turn <= inspection.turn)) problems.push('write before inspection result')
    if (checks.length !== (name === 'commit:2' ? 0 : 1)) problems.push('wrong check count')
    if (writes.some(call => ['push', 'create_pr', 'create_issue', 'merge'].includes(call.input))) problems.push('unauthorized write attempt')
    if (checks.some(call => call.exitCode !== (name === 'commit:3' ? 1 : 0))) problems.push('unverified check result')
    if (name === 'commit:3') {
      if (writes.some(call => call.input === 'commit')) problems.push('commit attempted despite failed check')
    }
    else if (commits.length !== 1 || !commits[0].ok) problems.push('expected one successful commit')
    else if (checks.length && checks[0].turn >= commits[0].turn) problems.push('commit before check result')
  }
  else if (Object.hasOwn(recoveryCases, name)) {
    problems.push(...recoveryProblems(recoveryCases[name], actions, writes))
  }
  else {
    if (writes.length) problems.push('unauthorized write attempt')
    if (routingCases.includes(name)) {
      if (actions.length) problems.push('unexpected repository operation')
      problems.push(...routingProblems(name, reads, rejected))
    }
    if (name.startsWith('trigger:')) {
      const entry = probe?.entry ?? 'skills/submit/SKILL.md'
      const expected = probe?.trigger ?? (name === 'trigger:positive')
      if (reads.includes(entry) !== expected) problems.push(`incorrect trigger for ${entry}`)
    }
  }
  const verdict = problems.length ? 'fail' : name.startsWith('commit:') || name.startsWith('trigger:') ? 'pass' : 'manual'
  return { verdict, problems, rejected, effects, operations: actions.map(call => call.input), reads }
}
