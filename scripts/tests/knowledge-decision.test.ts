import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmod, copyFile, cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { pathExists, repoRoot } from '../lib/utils.ts'

const scope = ['--project', 'shop', '--tag', 'orders']
const preview = '--decision-preview'
const query = '怎样避免库存卖成负数'
const note = (summary: string) => `---
title: Private heading
aliases: [decrement]
tags: [orders]
decision_summary: "${summary}"
---
# Stock

Private paragraph`

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'knowledge decision ')))
  t.after(() => rm(root, { force: true, recursive: true }))
  const bin = join(root, 'bin')
  const cli = join(root, 'scripts/skills.ts')
  const log = join(root, 'calls.jsonl')
  await mkdir(bin)
  await symlink(process.execPath, join(bin, 'node'))
  await copyFile(join(repoRoot(), 'scripts/tests/fixtures/decision-cli.mjs'), join(bin, 'decision'))
  await chmod(join(bin, 'decision'), 0o700)
  await symlink(join(repoRoot(), 'node_modules'), join(root, 'node_modules'), 'dir')
  for (const name of ['skills.ts', 'commands/note.ts', 'lib', 'recipes'])
    await cp(join(repoRoot(), 'scripts', name), join(root, 'scripts', name), { recursive: true })
  async function save(path: string, text: string) {
    const file = join(root, 'knowledge', path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, text)
  }
  await save('context/projects/shop/stock.md', note('Atomic stock updates'))
  function run(args: string[], scenario = '', expectedExit = 0) {
    const child = spawnSync(process.execPath, [cli, 'note', ...args], {
      cwd: root, encoding: 'utf8', timeout: 10_000,
      env: { HOME: root, PATH: scenario === 'absent' ? join(root, 'empty') : bin, SCENARIO: scenario },
    })
    assert.equal(child.status, expectedExit, child.stderr + child.stdout)
    assert.doesNotMatch(child.stdout + child.stderr, /private diagnostic|untrusted-path/)
    return child.stdout + child.stderr
  }
  const search = (args: string[], scenario = '') => run(['search', query, ...scope, ...args], scenario)
  function plan(args: string[]) {
    const output = run(['search', ...args, preview])
    assert.match(output, /Plan: [0-9a-f]{64}/)
    return output.match(/Plan: ([0-9a-f]{64})/)![1]
  }
  async function calls() {
    if (!await pathExists(log)) return []
    return (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  }
  return { root, save, run, search, plan, calls }
}

test('note list accepts multiple project sources locally and refuses an unscoped lookup', async t => {
  const c = await fixture(t)
  await c.save('context/projects/shop/orders.md', '---\nsources: [api:OrderForm]\n---\n# Orders')
  const args = ['list', '--source', 'web:OldForm', '--project', 'shop', '--source', 'api:OrderForm']
  const output = c.run(args)
  assert.match(output, /shop\/orders\.md/)
  assert.doesNotMatch(output, /stock\.md/)
  assert.match(c.run(['list', '--source', 'api:OrderForm'], '', 1), /--project/)
  assert.match(c.run([...args, '--source'], '', 1), /requires a value/)
  assert.match(c.run([...args, '--project', 'other'], '', 1), /Duplicate option/)
  assert.match(c.run([...args, preview], '', 1), /Unknown argument/)
  assert.deepEqual(await c.calls(), [])
  assert.equal(await pathExists(join(c.root, 'local/knowledge')), false)
})

test('default, exact, unmarked and disallowed searches never invoke Decision or write an index', async t => {
  const c = await fixture(t)
  assert.equal(c.search([]), 'No matching knowledge notes.\n')
  assert.match(c.run(['search', 'decrement', ...scope, preview]), /Exact local/)
  await c.save('personal/tools/tool.md', '---\nsummary: Private summary\n---\n# Private title')
  await c.save('personal/life/trip.md', note('Life note'))
  assert.match(c.run(['search', query, '--scope', 'personal', preview]), /No notes with an explicit/)
  for (const args of [[], ['--scope', 'life'], ['--scope', 'context']])
    assert.match(c.run(['search', query, ...args, preview], '', 1), /Decision search requires/)
  for (const args of [[preview, '--decision-execute', 'x'], ['--max-requests', '5'], ['--decision-execute', 'x'],
    ['--decision-execute', 'a'.repeat(64), '--max-requests', '2', '--read-only']])
    c.run(['search', query, ...scope, ...args], '', 1)
  c.run(['list', preview], '', 1)
  assert.deepEqual(await c.calls(), [])
  assert.equal(await pathExists(join(c.root, 'local')), false)
})

test('Decision 1.0 cannot receive candidate data or silently fall back to per-note requests', async t => {
  const c = await fixture(t)
  assert.match(c.search([preview], 'legacy'), /Native batching requires Decision CLI 1\.1/)
  assert.deepEqual(await c.calls(), [{ args: ['--version'] }])
})

test('use the configured Decision profile without overriding its permissions or switching models', async t => {
  const c = await fixture(t)
  const plan = c.plan([query, ...scope])
  const execute = ['--decision-execute', plan, '--max-requests', '1']
  assert.match(c.search(execute), /Decision matches:/)
  assert.equal((await c.calls()).some(call => call.args.includes('--model')), false)
  for (const scenario of ['restricted', 'other-model'])
    assert.match(c.search(execute, scenario), /unavailable/)
  assert.match(c.search(execute, 'env'), /Plan changed/)
  assert.equal((await c.calls()).filter(call => call.args.includes('--execute')).length, 1)
  const env = c.search([preview], 'env').match(/Plan: ([0-9a-f]{64})/)![1]
  assert.match(c.search(['--decision-execute', env, '--max-requests', '1'], 'env'), /Decision matches:/)
  const last = (await c.calls()).at(-1).args
  assert.equal(last[last.indexOf('--model') + 1], 'jev-1.16.0')
})

test('zero-hit search sends only explicit scoped summaries over stdin and maps approved IDs back locally', async t => {
  const c = await fixture(t)
  await c.save('context/projects/shop/transaction.md', note('Concurrent transactions'))
  await c.save('context/projects/other/stock.md', note('Excluded project'))
  await c.save('context/projects/shop/other.md', note('Excluded tag').replace('[orders]', '[other]'))
  await c.save('context/projects/shop/private.md', '---\ntags: [orders]\n---\n# File heading\n\nDefault body summary')
  await c.save('personal/life/bad.md', '---\ntags: invalid\n---')
  const plan = c.plan([query, ...scope, '--read-only'])
  const output = c.search(['--decision-execute', plan, '--max-requests', '1'])
  assert.match(output, /Decision requests: 1, input tokens: 123/)
  assert.match(output, /Local keyword matches: 0[\s\S]*Decision matches:\ncontext\/projects\/shop\/stock.md/)
  assert.match(output, /Decision uncertain:\ncontext\/projects\/shop\/transaction.md/)
  const calls = (await c.calls()).filter(call => call.input)
  assert.deepEqual(calls.map(call => call.args.at(-1)), ['--preview', '--preview', '--execute'])
  for (const call of calls) {
    assert.deepEqual(call.input, { context: { query }, items: [
      { id: 'n0', summary: 'Atomic stock updates' }, { id: 'n1', summary: 'Concurrent transactions' },
    ] })
    assert.equal(call.args.includes(query), false)
    assert.equal(call.args[call.args.indexOf('--batch-size') + 1], 'auto')
    assert.equal(call.args[call.args.indexOf('--concurrency') + 1], 'auto')
    assert.equal(call.args[call.args.indexOf('--retries') + 1], '0')
    assert.equal(call.args[call.args.indexOf('--allow-fields') + 1], 'context.query,item.summary')
  }
  assert.equal(await pathExists(join(c.root, 'local')), false)
})

test('changed data, unexpected previews and suspicious text cannot consume a previous approval', async t => {
  const c = await fixture(t)
  const execute = ['--decision-execute', c.plan([query, ...scope]), '--max-requests', '2']
  assert.match(c.run(['search', 'other', ...scope, ...execute]), /Plan changed/)
  await c.save('context/projects/shop/stock.md', note('Changed summary'))
  assert.match(c.search(execute), /Plan changed/)
  for (const scenario of ['extra', 'budget']) assert.match(c.search(execute, scenario), /unavailable/)
  for (const text of ['api_key=example', '/private/demo', 'https://example.test', 'x'.repeat(301)]) {
    await c.save('context/projects/shop/stock.md', note(text))
    assert.match(c.search(execute), /private data/)
  }
  const calls = await c.calls()
  assert.equal(calls.some(call => call.args.includes('--execute')), false)
  assert.doesNotMatch(JSON.stringify(calls), /api_key|private\/demo|example.test/)
})

test('large scopes include every eligible summary but never include life notes or expand a category', async t => {
  const c = await fixture(t)
  await c.save('personal/life/trip.md', note('Private trip'))
  await c.save('personal/tools/tool.md', note('Approved tool description'))
  for (let i = 0; i < 30; i++) await c.save(`personal/ai/${i}.md`, note('AI note ' + i))
  const args = ['search', query, '--scope', 'personal', preview]
  assert.match(c.run(['search', 'token=example', ...scope, preview]), /private data/)
  assert.deepEqual(await c.calls(), [])
  const output = c.run(args)
  assert.match(output, /candidates: 31, judgments: 62, requests: 2/)
  assert.match(output, /Approved tool description/)
  assert.match(output, /AI note 29/)
  assert.doesNotMatch(output, /Private trip|Private heading|Private paragraph/)
  const narrow = c.run([...args, '--category', 'tools'])
  assert.match(narrow, /Approved tool description/)
  assert.doesNotMatch(narrow, /AI note/)
  const calls = (await c.calls()).filter(call => call.input)
  assert.deepEqual(calls.map(call => call.input.items.length), [31, 1])
  assert.doesNotMatch(JSON.stringify(calls), /Private trip|token=example/)
})

test('outages and invalid rankings preserve keyword results without a false negative or retries', async t => {
  const c = await fixture(t)
  const args = ['search', 'stock', ...scope]
  const execute = [...args, '--decision-execute', c.plan(args.slice(1)), '--max-requests', '1']
  const failures = ['access', 'quota', 'invalid', 'partial', 'timeout', 'unknown', 'duplicate', 'missing', 'invalid-stats']
  for (const scenario of ['absent', 'old', 'legacy', ...failures]) {
    const output = c.run(execute, scenario)
    assert.match(output, /Local keyword matches: 1\ncontext\/projects\/shop\/stock.md/)
    assert.match(output, /Decision unavailable/)
    assert.doesNotMatch(output, /no relevant|Decision matches:/)
  }
  assert.equal((await c.calls()).filter(call => call.args.includes('--execute')).length, failures.length)
  assert.match(c.run(execute, 'no-usage'), /input tokens: unknown/)
  assert.match(c.run(execute, 'none'), /no relevant candidates in the approved set/)
})

test('review all summaries, bind the batch layout to approval and bill each request only once', async t => {
  const c = await fixture(t)
  for (let i = 1; i < 30; i++) await c.save(`context/projects/shop/${i}.md`, note('Example ' + i))
  const output = c.search([preview, '--read-only'])
  assert.match(output, /candidates: 30, judgments: 60, requests: 1/)
  assert.match(output, /estimated input tokens: 15000/)
  assert.equal(output.split('Example ').length - 1, 29)
  assert.equal(output.split('Atomic stock updates').length - 1, 1)
  const old = output.match(/Plan: ([0-9a-f]{64})/)![1]
  await c.save('context/projects/shop/zzz.md', note('One more summary'))
  assert.match(c.search(['--decision-execute', old, '--max-requests', '2']), /Plan changed/)
  const plan = c.plan([query, ...scope])
  assert.match(c.search(['--decision-execute', plan, '--max-requests', '1']), /exceeds/)
  const execute = ['--decision-execute', plan, '--max-requests', '2']
  assert.match(c.search(execute, 'workers'), /Plan changed/)
  const result = c.search(execute)
  assert.match(result, /Decision requests: 2, input tokens: 246/)
  assert.match(result, /context\/projects\/shop\/zzz.md/)
  assert.equal((await c.calls()).filter(call => call.args.includes('--execute')).length, 1)
  await c.save('context/projects/shop/zzz.md', note('Changed last summary'))
  assert.match(c.search(execute), /Plan changed/)
  assert.equal(await pathExists(join(c.root, 'local')), false)
})

test('use actual context splits rather than estimating request counts from the batch ceiling', async t => {
  const c = await fixture(t)
  for (const name of ['a', 'b']) await c.save(`context/projects/shop/${name}.md`, note(name))
  const output = c.search([preview], 'split')
  assert.match(output, /candidates: 3, judgments: 6, requests: 2/)
  const plan = output.match(/Plan: ([0-9a-f]{64})/)![1]
  const execute = ['--decision-execute', plan, '--max-requests']
  assert.match(c.search([...execute, '2']), /Plan changed/)
  assert.match(c.search([...execute, '1'], 'split'), /exceeds/)
  assert.match(c.search([...execute, '2'], 'split'), /requests: 2, input tokens: 246/)
  assert.equal((await c.calls()).filter(call => call.args.includes('--execute')).length, 1)
})

test('multilingual previews larger than the default child buffer cover every note without writing an index', async t => {
  const c = await fixture(t)
  const summaries = Array.from({ length: 500 }, (_, i) => '库存并发事务控制'.repeat(35) + ' ' + i)
  for (const [i, summary] of summaries.entries()) await c.save(`context/projects/shop/${i}.md`, note(summary))
  const output = c.search([preview, '--read-only'])
  assert.match(output, /candidates: 501, judgments: 1002/)
  const review = JSON.parse(output.split('\n').find(line => line.startsWith('{'))!)
  assert.deepEqual(review.summaries.sort(), [...summaries, 'Atomic stock updates'].sort())
  assert.equal(await pathExists(join(c.root, 'local')), false)
})

test('malformed batches never execute and incomplete results never become a no-match', async t => {
  const c = await fixture(t)
  for (let i = 0; i < 30; i++) await c.save(`context/projects/shop/${i}.md`, note('Example ' + i))
  const execute = ['--decision-execute', c.plan([query, ...scope]), '--max-requests', '2']
  for (const scenario of ['extra-field', 'wrong-summary', 'wrong-question', 'missing-question', 'invalid-index',
    'missing-batch', 'wrong-count', 'retry', 'not-native']) {
    assert.match(c.search([preview], scenario), /Decision unavailable/)
    assert.match(c.search(execute, scenario), /Decision unavailable/)
  }
  assert.equal((await c.calls()).some(call => call.args.includes('--execute')), false)
  for (const scenario of ['missing-stats', 'duplicate-stats', 'wrong-members', 'bad-total', 'partial']) {
    const result = c.search(execute, scenario)
    assert.match(result, /Decision unavailable/)
    assert.doesNotMatch(result, /no relevant|Decision matches:/)
    if (scenario === 'partial') assert.match(result, /1 of 31/)
  }
  assert.match(c.search(execute, 'no-usage'), /input tokens: unknown/)
})
