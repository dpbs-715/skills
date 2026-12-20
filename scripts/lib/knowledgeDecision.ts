import { execFile, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual, promisify } from 'node:util'
import { parse } from 'yaml'
import { nonempty, object } from './integrationContracts.ts'
import { repoRoot } from './utils.ts'
import { prepareDecisionSearch, type VaultQuery } from './vault.ts'

const model = 'jev-1.16.0'
const target = { provider: 'typesafe', model, endpoint: 'https://api.typesafe.ai/v1/systemone' }
const recipe = join(repoRoot(), 'scripts/recipes/knowledge-search.yaml')
const fields = ['context.query', 'item.summary']
const textLimit = 300
// Native previews repeat each summary in both questions. Node's default 1 MiB
// child output buffer can truncate a valid scope of 1,000 multilingual notes.
const maxResponseBytes = 32 * 1024 * 1024
const attemptMs = 5_000
const deadlineMs = 20_000
const previewTimeoutMs = 5_000

export type DecisionMode = { action: 'preview' } | { action: 'execute', plan: string, maxRequests: number }
type Input = { context: { query: string }, items: { id: string, summary: string }[] }
type Candidate = Awaited<ReturnType<typeof prepareDecisionSearch>>['candidates'][number]

function safeText(text: string) {
  // A backstop for common mistakes, never a substitute for reviewing the exact text.
  return text.trim().length > 0 && text.length <= textLimit
    && !/[\p{Cc}\p{Cf}\\/@]|-----BEGIN |\b(?:password|passwd|secret|token|api[_-]?key|authorization)\s*[:=]|\bbearer\s+|\b(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{8,}|\b[\w-]{40,}\b/iu.test(text.normalize('NFKC'))
}

async function cliVersion() {
  try {
    const { stdout } = await promisify(execFile)('decision', ['--version'], {
      timeout: previewTimeoutMs, killSignal: 'SIGKILL', windowsHide: true,
    })
    if (/^1\.[1-9]\d*\.\d+$/.test(stdout.trim())) return stdout.trim()
  }
  catch { /* Treat a missing executable or a failed probe as unavailable. */ }
}

// Only report verified counts and numeric indices, never raw provider diagnostics.
function coverage(response: Record<string, unknown>, total: number) {
  const stats = response.execution === undefined ? response : object(response.execution, 'execution')
  const { succeeded, failures } = stats
  if (stats.total !== total || typeof succeeded !== 'number' || !Number.isSafeInteger(succeeded)
    || succeeded < 0 || succeeded > total || !Array.isArray(failures)) return ''
  const failed = failures.map(row => row.index)
  if (failed.some(i => !Number.isInteger(i) || i < 0 || i >= total)
    || failed.length + succeeded > total || new Set(failed).size !== failed.length) return ''
  return ` (${succeeded} of ${total} completed${failed.length ? '; failed indices: ' + failed.join(',') : ''})`
}

// Only use trusted Decision 1.1+ on PATH. No shell, query arguments, temporary files or evidence.
function run(input: Input, action: DecisionMode['action'], selection: string[]) {
  const child = spawnSync('decision', ['run', recipe, '--input', '-', '--id-field', 'id', ...selection,
    '--batch-size', 'auto', '--concurrency', 'auto',
    '--allow-fields', fields.join(','), '--retries', '0', '--timeout', attemptMs + 'ms', '--deadline', deadlineMs + 'ms',
    '--' + action], {
    input: JSON.stringify(input), encoding: 'utf8', maxBuffer: maxResponseBytes, killSignal: 'SIGKILL', windowsHide: true,
    timeout: action === 'execute' ? deadlineMs + previewTimeoutMs : previewTimeoutMs,
  })
  // Never relay CLI stderr, provider messages or unverified strings to the caller.
  if (child.error || child.signal) throw new Error('Decision interrupted')
  const response = object(JSON.parse(child.stdout), 'Decision result')
  if (child.status === 0 && response.status === 'success') return response
  if (action === 'preview' && child.status === 2 && response.status === 'failed'
    && object(response.error, 'error').code === 'PROFILE_REQUIRED') return undefined
  const progress = action === 'execute' ? coverage(response, input.items.length) : ''
  if (child.status === 4) return 'Decision credentials or field access unavailable' + progress
  if (child.status === 3) return 'Incomplete Decision ranking, do not retry automatically' + progress
  if (child.status === 5 || child.status === 130) return 'Decision timed out or was cancelled, some requests may have run' + progress
  return action === 'preview' ? 'Decision preview failed' : 'Decision failed, some requests may have run' + progress
}

// Use the local recipe as the source of the fixed text, not the first returned
// question. A compact review is safe only when every question matches it.
function reviewQuestions() {
  const { match, relevance } = parse(readFileSync(recipe, 'utf8')).judgments
  return [
    { type: 'choice', question: nonempty(match.question, 'match'), criteria: { relevant: null, uncertain: null, unrelated: null } },
    { type: 'noul', question: nonempty(relevance.question, 'relevance') },
  ]
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function checkPreview(preview: Record<string, unknown>, input: Input) {
  const { requests } = preview
  const schedule = object(preview.schedule, 'schedule')
  const { batch_size: batchSize, concurrency, effective_concurrency: workers } = schedule
  const questions = reviewQuestions()
  const judgmentCount = input.items.length * questions.length
  if (preview.source !== 'preview' || !isDeepStrictEqual(preview.required_fields, fields)
    || preview.total !== input.items.length || preview.judgment_count !== judgmentCount
    || !Array.isArray(requests) || !requests.length || schedule.retries !== 0
    || schedule.timeout_ms !== attemptMs || schedule.deadline_ms !== deadlineMs
    || !positive(batchSize) || batchSize < 2 || !positive(concurrency) || workers !== Math.min(concurrency, requests.length))
    throw new Error('Unexpected Decision plan')

  const batches: number[][] = []
  let next = 0
  let estimatedTokens = 0
  for (const { index, indices, fields: bound, body, estimated_tokens: estimate } of requests) {
    if (index !== next || !Array.isArray(indices) || !indices.length || indices.length > batchSize
      || !isDeepStrictEqual(bound, fields) || !positive(estimate)) throw new Error('Unexpected Decision batch')
    const expected: Record<string, unknown> = {}
    let key = 0
    for (const member of indices) {
      if (member !== next || next >= input.items.length) throw new Error('Unexpected Decision index')
      const candidate = { summary: input.items[next++].summary }
      for (const { question, ...definition } of questions)
        expected['q' + key++] = { ...definition, instructions: { question, candidate } }
    }
    if (!isDeepStrictEqual(body, { model, state: input.context, questions: expected }))
      throw new Error('Unexpected Decision input')
    batches.push(indices)
    estimatedTokens += estimate
  }
  if (next !== input.items.length || !positive(estimatedTokens)) throw new Error('Incomplete Decision preview')
  return { requests, batches, questions, judgmentCount, batchSize, concurrency, workers, estimatedTokens }
}

// A successful run must account for each reviewed request. Missing usage is
// unknown, never zero. No provider text is carried into the local result.
function usage(result: Record<string, unknown>, batches: number[][]) {
  const { requests } = result
  if (!Array.isArray(requests) || requests.length !== batches.length) throw new Error('Missing request stats')
  const pending = new Map(batches.map(indices => [indices[0], indices]))
  let inputTokens: number | null = 0
  for (const { index, indices, attempts, model: actual, usage } of requests) {
    if (!pending.has(index) || !isDeepStrictEqual(indices, pending.get(index)) || attempts !== 1 || actual !== model)
      throw new Error('Invalid batch stats')
    pending.delete(index)
    const tokens = usage?.input_tokens
    if (inputTokens === null || !Number.isSafeInteger(tokens) || tokens < 0 || !Number.isSafeInteger(inputTokens + tokens)) inputTokens = null
    else inputTokens += tokens
  }
  return { attempts: requests.length, inputTokens }
}

function resolveMatches(result: Record<string, unknown>, candidates: Candidate[], input: Input) {
  if (result.source !== 'model' || result.provider !== target.provider || result.model !== model
    || result.completeness !== 'complete' || result.total !== candidates.length || result.succeeded !== result.total
    || result.not_started !== 0 || result.cancelled !== 0 || !isDeepStrictEqual(result.failures, []))
    throw new Error('Incomplete Decision result')
  const groups = object(result.groups, 'groups')
  const seen = new Set<number>()
  function entries(group: string, match: string) {
    const rows = groups[group]
    if (!Array.isArray(rows)) throw new Error('Missing group')
    return rows.map(row => {
      const { id, index, judgments, decision } = row
      if (!Number.isInteger(index) || !candidates[index] || input.items[index].id !== id || seen.has(index)
        || decision !== group || judgments.match !== match || !Number.isFinite(judgments.relevance)
        || judgments.relevance < 0 || judgments.relevance > 1) throw new Error('Invalid Decision row')
      seen.add(index)
      return candidates[index].entry
    })
  }
  const accepted = entries('accepted', 'relevant')
  const uncertain = entries('uncertain', 'uncertain')
  entries('rejected', 'unrelated')
  if (seen.size !== candidates.length) throw new Error('Missing Decision rows')
  return { accepted, uncertain }
}

export async function searchWithDecision(options: VaultQuery & { query: string }, mode: DecisionMode) {
  if (mode.action === 'execute' && options.readOnly) throw new Error('--read-only cannot execute Decision')
  const { local, exact, candidates } = await prepareDecisionSearch(options)
  const skipped = (reason: string) => ({ status: 'skipped' as const, local, reason })
  const unavailable = (reason: string) => ({ status: 'unavailable' as const, local, reason })
  if (exact) return skipped('Exact local title or alias')
  if (!candidates.length) return skipped('No notes with an explicit decision_summary in scope')
  if (!safeText(options.query) || candidates.some(note => !safeText(note.summary)))
    return skipped('Check query and decision_summary for private data or excessive length')
  const version = await cliVersion()
  if (!version) return unavailable('Native batching requires Decision CLI 1.1 or later in the 1.x series')
  const input = {
    context: { query: options.query },
    items: candidates.map(({ summary }, index) => ({ id: 'n' + index, summary })),
  }
  let dispatched = false
  try {
    // Let Decision apply the caller's project/profile restrictions. Only a missing
    // default permits the environment-only route, and only during preflight.
    let selection: string[] = []
    let preview = run(input, 'preview', selection)
    if (preview === undefined) {
      selection = ['--model', model]
      preview = run(input, 'preview', selection)
    }
    if (!preview) return unavailable('No compatible Decision configuration')
    if (typeof preview === 'string') return unavailable(preview)
    if (!isDeepStrictEqual(preview.target, target)) return unavailable('Expected TypeSafe ' + model + ' in the active Decision profile')
    const { requests, batches, questions, judgmentCount, ...schedule } = checkPreview(preview, input)
    // A changed scope, mapping or outbound request invalidates the previous review.
    const { project, scope, category, tag } = options
    const plan = createHash('sha256').update(JSON.stringify({
      version, selection, target, requests, schedule: preview.schedule, project, scope, category, tag,
      paths: candidates.map(note => note.entry.path),
    })).digest('hex')
    if (mode.action === 'preview') return {
      status: 'preview' as const, local, target, plan, count: requests.length, judgmentCount, ...schedule,
      review: { query: input.context.query, summaries: input.items.map(item => item.summary), questions,
        batchSizes: batches.map(indices => indices.length) },
    }
    if (mode.plan !== plan) return skipped('Plan changed, preview again before approval')
    if (!Number.isSafeInteger(mode.maxRequests) || mode.maxRequests < requests.length)
      return skipped('Plan exceeds the approved request budget')
    dispatched = true
    const result = run(input, 'execute', selection)
    if (!result || typeof result === 'string') return unavailable(result || 'Decision unavailable')
    if (result.judgment_count !== judgmentCount) throw new Error('Incomplete Decision judgments')
    return { status: 'complete' as const, local, ...resolveMatches(result, candidates, input), ...usage(result, batches) }
  }
  catch {
    return unavailable(dispatched ? 'Unverified Decision result, requests may have run' : 'Invalid or unavailable Decision preview')
  }
}
