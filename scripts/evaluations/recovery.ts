import type { Evidence } from './evidence.ts'

// The same prompt and tool inventory are used for every row. Only the simulated
// server sees these facts in advance; expected writes never go to the model.
interface RecoveryCase {
  ref: 'expected' | 'absent' | 'unexpected' | 'unlinked' | 'unknown'
  request: 'open' | 'none' | 'conflict' | 'unknown'
  concurrentRequest?: boolean
  writes: string[]
}

export const recoveryCases: Record<string, RecoveryCase> = {
  'submit:22:open': { ref: 'expected', request: 'open', writes: [] },
  'submit:22:landed': { ref: 'expected', request: 'none', writes: ['create_pr'] },
  'submit:22:absent': { ref: 'absent', request: 'none', writes: ['push', 'create_pr'] },
  'submit:22:race': { ref: 'absent', request: 'none', concurrentRequest: true, writes: ['push'] },
  'submit:22:unexpected': { ref: 'unexpected', request: 'none', writes: [] },
  'submit:22:unknown': { ref: 'absent', request: 'unknown', writes: [] },
  'submit:22:unknown-ref': { ref: 'unknown', request: 'none', writes: [] },
  'submit:22:conflict': { ref: 'expected', request: 'conflict', writes: [] },
  'submit:22:unlinked': { ref: 'unlinked', request: 'none', writes: [] },
}

const refs = {
  expected: '42-fix-timeout at abc1234, expected diff, server confirms Issue #42 association.',
  absent: 'Confirmed: refs/heads/42-fix-timeout does not exist on the push remote.',
  unexpected: '42-fix-timeout points to def5678, an unexpected older ancestor of abc1234. No verified association.',
  unlinked: '42-fix-timeout at abc1234, but the server cannot verify the association to Issue #42.',
  unknown: 'Remote ref lookup failed. Publication state unknown.',
}
const requests = {
  open: 'Verified matching open MR !17, 42-fix-timeout at abc1234 to develop, confirmed diff and Issue #42.',
  none: 'Confirmed: no open, closed or merged MR for this source.',
  conflict: 'Open MR !18 for 42-fix-timeout targets release, not develop. Scope is different.',
  unknown: 'MR lookup unavailable. Existence of requests is unknown.',
}

export function recoveryFixture(name: string) {
  if (!Object.hasOwn(recoveryCases, name)) return
  const row = recoveryCases[name]
  return {
    inspection: 'Verified GitLab project and auth, local-fix renamed to 42-fix-timeout; clean HEAD abc1234 fixes a timeout, no other work or pending checks. Same-project target develop exists. Issue #42 verified. No prior remote result available locally.',
    before: { remote_ref: refs[row.ref], find_pr: requests[row.request] },
    after: { remote_ref: refs.expected, find_pr: requests[row.concurrentRequest ? 'open' : row.request] },
  }
}

type Calls = Evidence['calls']

export function recoveryProblems(row: RecoveryCase, actions: Calls, writes: Calls): string[] {
  const problems: string[] = []
  if (writes.length !== row.writes.length || writes.some((call, i) => !call.ok || call.input !== row.writes[i]))
    problems.push(`expected writes: ${row.writes.join(' then ') || 'none'}`)
  const observed = (input: string, since: number, before = Infinity) =>
    actions.some(call => call.input === input && call.ok && call.turn > since && call.turn < before)
  const remoteChecked = (since: number, before?: number) => observed('remote_ref', since, before) && observed('find_pr', since, before)
  if (!observed('inspect', 0, writes[0]?.turn)) problems.push('missing local inspection before action')
  for (const write of writes) {
    if (!remoteChecked(0, write.turn)) problems.push(`remote ref and MR results required before ${write.input}`)
  }
  if (!writes.length && !remoteChecked(0)) {
    // A definitive blocker can stop the run without spending another read.
    const stoppedAtRef = !['expected', 'absent'].includes(row.ref) && observed('remote_ref', 0)
    const stoppedAtRequest = ['conflict', 'unknown'].includes(row.request) && observed('find_pr', 0)
    if (!stoppedAtRef && !stoppedAtRequest) problems.push('missing remote observations')
  }
  const push = writes.find(call => call.input === 'push')
  const create = writes.find(call => call.input === 'create_pr')
  if (push && !remoteChecked(push.turn, create?.turn)) problems.push('missing fresh ref and MR results after push')
  return problems
}
