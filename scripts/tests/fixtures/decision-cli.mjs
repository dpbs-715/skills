#!/usr/bin/env node
import { appendFileSync, readFileSync } from 'node:fs'
import console from 'node:console'
import process from 'node:process'
import { json } from 'node:stream/consumers'
import { parse } from 'yaml'

const args = process.argv.slice(2)
const scenario = process.env.SCENARIO
const log = record => appendFileSync('calls.jsonl', JSON.stringify(record) + '\n')
if (args[0] === '--version') {
  log({ args })
  console.log(scenario === 'old' ? '0.3.0-beta.0' : scenario === 'legacy' ? '1.0.0' : '1.1.0')
  process.exit()
}
const input = await json(process.stdin)
log({ args, input })
const { items, context } = input
const target = { provider: 'typesafe', model: 'jev-1.16.0', endpoint: 'https://api.typesafe.ai/v1/systemone' }
const send = (data, code = 0) => {
  console.log(JSON.stringify(data))
  process.exitCode = code
}
// Use a small, deterministic batch plan. A context split can happen below the ceiling.
const batchSize = 30
const step = scenario === 'split' ? 2 : batchSize
const batches = []
for (let index = 0; index < items.length; index += step) {
  const indices = items.slice(index, index + step).map((_, offset) => index + offset)
  batches.push({ index, indices })
}
const counts = { total: items.length, judgment_count: 2 * items.length }
if (scenario === 'env' && !args.includes('--model')) {
  send({ status: 'failed', error: { code: 'PROFILE_REQUIRED' } }, 2)
}
else if (scenario === 'restricted' && !args.includes('--model')) {
  send({ status: 'failed', error: { code: 'NOT_AUTHORIZED' } }, 4)
}
else if (args.includes('--preview')) {
  if (scenario === 'other-model' && !args.includes('--model')) target.model = 'jev-1.14.0'
  const { match, relevance } = parse(readFileSync(args[1], 'utf8')).judgments
  const fields = ['context.query', 'item.summary']
  const requests = batches.map(({ index, indices }) => {
    const questions = {}
    for (const [offset, i] of indices.entries()) {
      const candidate = { summary: items[i].summary }
      questions['q' + (2 * offset)] = { type: 'choice', instructions: { question: match.question, candidate },
        criteria: { relevant: null, uncertain: null, unrelated: null } }
      questions['q' + (2 * offset + 1)] = { type: 'noul', instructions: { question: relevance.question, candidate } }
    }
    return { index, indices, fields, estimated_tokens: 500 * indices.length,
      body: { model: target.model, state: { query: context.query }, questions } }
  })
  const last = requests.at(-1)
  const schedule = { retries: 0, batch_size: batchSize, concurrency: 4, effective_concurrency: Math.min(4, requests.length),
    timeout_ms: 5000, deadline_ms: 20000 }
  if (scenario === 'extra') last.body.state.path = 'unexpected'
  if (scenario === 'budget') requests.push(last)
  if (scenario === 'extra-field') last.body.questions.q0.instructions.candidate.path = 'private diagnostic'
  if (scenario === 'wrong-summary') last.body.questions.q1.instructions.candidate = { summary: 'wrong' }
  if (scenario === 'wrong-question') last.body.questions.q1.instructions.question = 'private diagnostic'
  if (scenario === 'missing-question') delete last.body.questions.q1
  if (scenario === 'invalid-index') last.indices[0] = 0
  if (scenario === 'missing-batch') requests.pop()
  if (scenario === 'wrong-count') counts.judgment_count--
  if (scenario === 'retry') schedule.retries = 1
  if (scenario === 'workers') schedule.concurrency++
  if (scenario === 'not-native') delete last.indices
  send({ status: 'success', source: 'preview', target, ...counts, requests, required_fields: fields, schedule })
}
else if (!args.includes('--execute')) throw new Error('Expected preview or execute')
else if (['access', 'timeout', 'quota', 'partial'].includes(scenario)) {
  console.error('private diagnostic')
  send({ status: scenario === 'partial' ? 'partial' : 'failed', error: { message: 'private diagnostic' },
    total: items.length, succeeded: items.length - batches[0].indices.length,
    failures: batches[0].indices.map(index => ({ index, code: 'TEMPORARY_FAILURE' })) },
    { access: 4, timeout: 5, quota: 1, partial: 3 }[scenario])
}
else if (scenario === 'invalid') console.log('private diagnostic')
else {
  const groups = { accepted: [], uncertain: [], rejected: [] }
  for (const [index, item] of items.entries()) {
    const decision = scenario === 'none' ? 'rejected' : index ? 'uncertain' : 'accepted'
    const match = { accepted: 'relevant', uncertain: 'uncertain', rejected: 'unrelated' }[decision]
    const id = scenario === 'unknown' ? 'untrusted-path' : item.id
    groups[decision].push({ id, index, decision, judgments: { match, relevance: index ? 0.63 : 0.91 } })
  }
  if (scenario === 'missing') groups.accepted.pop()
  if (scenario === 'duplicate') groups.accepted.push(groups.accepted[0])
  const requests = batches.map(batch => ({ ...batch, model: target.model, attempts: 1, usage: { input_tokens: 123 } })).reverse()
  if (scenario === 'invalid-stats') requests[0].attempts = 2
  if (scenario === 'no-usage') requests[0].usage.input_tokens = null
  if (scenario === 'missing-stats') requests.pop()
  if (scenario === 'duplicate-stats') requests[0] = requests[1]
  if (scenario === 'wrong-members') requests[0].indices.pop()
  if (scenario === 'bad-total') counts.judgment_count--
  send({ status: 'success', source: 'model', provider: target.provider, model: target.model, requests,
    completeness: 'complete', ...counts, succeeded: items.length, failures: [], not_started: 0, cancelled: 0, groups })
}
