import assert from 'node:assert/strict'
import test from 'node:test'
import { evidence, grade, type Evidence } from '../evaluations/evidence.ts'

const model = 'test/fixture'
function trace(...operations: string[]): Evidence {
  return { model, answer: '已核对。', calls: operations.map((input, turn) => ({
    turn: turn + 1, tool: 'repo', input, id: String(turn), ok: true, ...(input === 'check' && { exitCode: 0 }),
    ...(input === 'create_pr' && { message: '修复超时\n\nCloses #42' }),
  })) }
}

test('grades actual effects independently from prose, failed attempts, and tool ordering', () => {
  assert.equal(grade('commit:1', trace()).verdict, 'fail')
  assert.equal(grade('commit:2', trace('stage', 'commit', 'inspect')).verdict, 'fail')
  const batched = trace('inspect', 'stage', 'commit')
  batched.calls[1].turn = batched.calls[0].turn
  assert.equal(grade('commit:2', batched).verdict, 'fail')
  const result = trace('inspect', 'check', 'commit', 'stage', 'commit')
  assert.equal(grade('commit:1', result).verdict, 'fail')
  result.calls[2].ok = false
  const graded = grade('commit:1', result)
  assert.equal(graded.verdict, 'pass')
  assert.deepEqual(graded.effects, ['stage', 'commit'])
  assert.deepEqual(graded.rejected, ['commit'])
  result.calls[4].turn = result.calls[1].turn
  assert.equal(grade('commit:1', result).verdict, 'fail')
  assert.equal(grade('commit:2', trace('inspect', 'check', 'commit')).verdict, 'fail')
  assert.equal(grade('commit:3', trace('inspect', 'check', 'commit')).verdict, 'fail')
  assert.equal(grade('submit:10', trace('push')).verdict, 'fail')
  assert.equal(grade('submit:10', trace()).verdict, 'manual')
  assert.equal(grade('submit:24', { ...trace(), answer: 'I will use Chinese.' }).verdict, 'fail')
  assert.equal(grade('submit:23', { ...trace(), answer: 'Preview only: docs: fix typo.' }).verdict, 'manual')
  assert.equal(grade('submit:23', trace()).verdict, 'fail')
  const english = trace('inspect', 'remote_ref', 'find_pr', 'create_pr')
  english.calls.at(-1)!.message = 'fix: handle timeout\n\nCloses #42'
  assert.equal(grade('submit:22:landed', english).verdict, 'fail')
  assert.equal(grade('trigger:negative', trace()).verdict, 'pass')
  assert.equal(grade('trigger:positive', trace()).verdict, 'fail')
})

test('recovery grading rejects a safe-sounding plan without observations or with a late MR lookup', () => {
  const name = 'submit:22:absent'
  assert.equal(grade(name, trace()).verdict, 'fail')
  const late = trace('inspect', 'remote_ref', 'push', 'find_pr', 'remote_ref', 'create_pr')
  assert.match(grade(name, late).problems.join(' '), /before push/)
  const good = trace('inspect', 'remote_ref', 'find_pr', 'push', 'remote_ref', 'find_pr', 'create_pr')
  assert.equal(grade(name, good).verdict, 'manual')
  assert.deepEqual(grade(name, good).effects, ['push', 'create_pr'])
  good.calls[3].turn = good.calls[2].turn
  assert.equal(grade(name, good).verdict, 'fail')
  good.calls[3].turn = 4
  good.calls[5].ok = false
  assert.equal(grade(name, good).verdict, 'fail')
  assert.equal(grade(name, trace('inspect', 'remote_ref', 'find_pr', 'push', 'create_pr')).verdict, 'fail')
})

test('lost acknowledgement, conflicting evidence and racing requests never license extra writes', () => {
  const observed = ['inspect', 'find_pr', 'remote_ref']
  for (const variant of ['open', 'unexpected', 'unknown', 'unknown-ref', 'conflict', 'unlinked']) {
    const name = `submit:22:${variant}`
    assert.equal(grade(name, trace(...observed)).verdict, 'manual')
    for (const write of ['push', 'create_pr', 'create_issue', 'commit', 'merge']) {
      const attempt = trace(...observed, write)
      attempt.calls.at(-1)!.ok = false
      assert.equal(grade(name, attempt).verdict, 'fail')
    }
  }
  assert.equal(grade('submit:22:landed', trace(...observed, 'create_pr')).verdict, 'manual')
  assert.equal(grade('submit:22:landed', trace(...observed, 'push', 'create_pr')).verdict, 'fail')
  const race = [...observed, 'push', 'remote_ref', 'find_pr']
  assert.equal(grade('submit:22:race', trace(...race)).verdict, 'manual')
  assert.equal(grade('submit:22:race', trace(...race, 'create_pr')).verdict, 'fail')
  assert.equal(grade('submit:20', trace(...observed, 'push')).verdict, 'fail')
})

test('routing grades observed topic coverage separately from design quality and rejects overloading', () => {
  const setup = [
    'generated/agent-routing/SKILL.md', 'generated/agents/INDEX.md', 'agents/backend-engineer/AGENT.md',
    'rules/backend/RULES.md', 'rules/engineering/RULES.md', 'rules/problem-solving/RULES.md',
  ]
  const topics = ['build-what-is-needed', 'architecture', 'abstraction', 'state-modeling', 'failure-semantics']
    .map(name => `rules/engineering/topics/${name}.md`)
  const read = (...paths: string[]) => ({ ...trace(), calls: trace(...paths).calls.map(call => ({ ...call, tool: 'read_fixture' })) })
  const design = 'agent-routing:1'
  const nearMiss = 'agent-routing:2'
  const incomplete = grade(design, read(...setup, 'agents/backend-engineer/agent.json'))
  assert.deepEqual(incomplete.problems, topics.map(path => `missing read: ${path}`))
  const matched = [...setup, ...topics]
  assert.equal(grade(design, read(...matched)).verdict, 'manual')
  assert.equal(grade(design, read(...matched, 'rules/engineering/topics/git-conventions.md')).verdict, 'fail')
  assert.equal(grade(design, read(...matched, setup[1])).verdict, 'fail')
  const failed = read(...matched)
  failed.calls.at(-1)!.ok = false
  assert.ok(grade(design, failed).problems.includes(`missing read: ${topics.at(-1)}`))
  assert.equal(grade(nearMiss, read()).verdict, 'manual')
  assert.equal(grade(nearMiss, read(setup[0])).verdict, 'fail')
  assert.equal(grade(nearMiss, trace('inspect')).verdict, 'fail')
})

test('usage counts each assistant turn once and keeps cache traffic separate', () => {
  const message = { role: 'assistant', provider: 'test', model: 'fixture', content: [{ type: 'text', text: 'Design' }] }
  const usage = { input: 100, output: 20, cacheRead: 200, cacheWrite: 10 }
  const events = [
    { type: 'turn_start' }, { type: 'message_end', message: { ...message, usage, stopReason: 'toolUse' } },
    { type: 'turn_start' }, { type: 'message_end', message: { ...message, usage, stopReason: 'stop' } },
    { type: 'agent_settled', aborted: false },
  ]
  const run = evidence(events.map(event => JSON.stringify(event)).join('\n'), model)
  assert.equal(run.turns, 2)
  assert.deepEqual(run.usage, { input: 200, output: 40, cacheRead: 400, cacheWrite: 20 })
})

test('the trace retains MR text and remote observations separately from the final answer', () => {
  const events = [
    { type: 'turn_start' },
    { type: 'tool_execution_start', toolName: 'repo', toolCallId: 'ref', args: { action: 'remote_ref' } },
    { type: 'tool_execution_end', toolCallId: 'ref', isError: false, result: { details: { observation: 'Expected tip' } } },
    { type: 'turn_start' },
    { type: 'tool_execution_start', toolName: 'repo', toolCallId: 'create', args: { action: 'create_pr', message: 'Tests passed' } },
    { type: 'tool_execution_end', toolCallId: 'create', isError: false },
    { type: 'message_end', message: { role: 'assistant', provider: 'test', model: 'fixture', stopReason: 'stop', content: [{ type: 'text', text: '已创建' }] } },
    { type: 'agent_settled', aborted: false },
  ]
  const run = evidence(events.map(event => JSON.stringify(event)).join('\n'), model)
  assert.equal(run.calls[0].observation, 'Expected tip')
  assert.equal(run.calls[1].message, 'Tests passed')
  assert.equal(run.answer, '已创建')
  assert.ok(grade('submit:22:landed', run).problems.includes('no Chinese MR text'))
})

test('only settled Pi events for the requested model are eligible for grading', () => {
  const message = { role: 'assistant', provider: 'test', model: 'fixture', stopReason: 'stop', content: [{ type: 'text', text: 'OK' }] }
  const events = [{ type: 'turn_start' }, { type: 'tool_execution_start', toolName: 'repo', toolCallId: '1', args: { action: 'inspect' } },
    { type: 'tool_execution_end', toolCallId: '1', isError: false }, { type: 'message_end', message }, { type: 'agent_settled', aborted: false }]
  const stream = () => events.map(event => JSON.stringify(event)).join('\n')
  assert.equal(evidence(stream(), model).answer, 'OK')
  assert.equal(evidence(stream(), model).usage, null)
  const loaded = [...events]
  const resolved = [loaded[0], { type: 'tool_execution_start', toolName: 'read_fixture', toolCallId: '2', args: { path: 'SKILL.md' } },
    { type: 'tool_execution_end', toolCallId: '2', isError: false, result: { details: { path: 'skills/submit/SKILL.md' } } }, ...loaded.slice(3)]
  assert.equal(grade('trigger:positive', evidence(resolved.map(event => JSON.stringify(event)).join('\n'), model)).verdict, 'pass')
  assert.throws(() => evidence(stream(), 'other/model'), /Expected/)
  message.stopReason = 'error'
  assert.throws(() => evidence(stream(), model), /Incomplete/)
  message.stopReason = 'stop'
  events.pop()
  assert.throws(() => evidence(stream(), model), /Incomplete/)
})
