import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { loadProbe } from '../evaluations/cases.ts'
import { grade } from '../evaluations/evidence.ts'
import { pathExists, repoRoot } from '../lib/utils.ts'

const exec = promisify(execFile)

test('indexed triggers use the requested skill and query, not an inferred answer or another skill read', async () => {
  const positive = await loadProbe(repoRoot(), 'trigger:commit:1')
  const negative = await loadProbe(repoRoot(), 'trigger:commit:3')
  const result = (path: string) => ({ model: 'offline/test', answer: 'OK', calls: [{ id: '1', tool: 'read_fixture', input: path, turn: 1, ok: true }] })
  assert.equal(positive.trigger, true)
  assert.equal(negative.trigger, false)
  assert.equal(grade(positive.name, result(positive.entry), positive).verdict, 'pass')
  assert.equal(grade(positive.name, result('skills/submit/SKILL.md'), positive).verdict, 'fail')
  assert.equal(grade(negative.name, result(negative.entry), negative).verdict, 'fail')
  await assert.rejects(loadProbe(repoRoot(), 'trigger:commit:0'), /Missing trigger/)
  await assert.rejects(loadProbe(repoRoot(), 'text:private-notes:1'), /Unsupported evaluation source/)
  assert.equal((await loadProbe(repoRoot(), 'text:personal-knowledge:1')).entry, 'skills/personal-knowledge/SKILL.md')
  await assert.rejects(loadProbe(repoRoot(), 'text:../local:1'), /Unknown case/)
})

// Exercise the real CLI and private files in a disposable checkout. A local
// executable emits deterministic events instead of contacting any provider.
test('offline comparisons isolate the control, publish blind pairs, and expire results only after completion', async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'eval-run-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  for (const path of ['scripts/evaluations', 'scripts/lib', 'agents', 'meta.template.ts', 'package.json', 'skills/investigate'])
    await cp(join(repoRoot(), path), join(root, path), { recursive: true })
  await symlink(join(repoRoot(), 'node_modules'), join(root, 'node_modules'), 'dir')
  const env = { HOME: root, PATH: `${root}:${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file', GIT_TERMINAL_PROMPT: '0' }
  await exec('git', ['init', '-q'], { cwd: root, env })
  await exec('git', ['add', 'skills'], { cwd: root, env })
  await writeFile(join(root, 'pi'), `#!${process.execPath}
import fs from 'node:fs'
const {files} = JSON.parse(fs.readFileSync('fixture.json', 'utf8'))
const policy = process.argv[process.argv.indexOf('--system-prompt') + 1]
const guided = Boolean(files['skills/investigate/SKILL.md'])
const supplied = Boolean(files['input/orders.md'])
if (!process.argv.includes('--no-builtin-tools') || JSON.stringify(files).includes('should_trigger')) process.exit(2)
if (supplied && (policy.includes('# Investigate') !== guided || policy.includes('Attributes the original workaround'))) process.exit(3)
if (process.argv.includes('offline/error')) process.exit(4)
const emit = row => console.log(JSON.stringify(row))
emit({type: 'turn_start'})
if (!supplied && policy.includes('Available skills:') && process.argv.at(-1).startsWith('/investigate')) {
  emit({type:'tool_execution_start',toolName:'read_fixture',toolCallId:'secret-id',args:{path:'skills/investigate/SKILL.md'}})
  emit({type:'tool_execution_end',toolCallId:'secret-id',isError:false})
}
const message = {role:'assistant', provider:'offline',model:'test',stopReason:'stop',usage:{input:10,output:4,cacheRead:2,cacheWrite:1},content:[{type:'text',text:guided?'guided':'unguided'}]}
emit({type:'message_end',message})
emit({type:'agent_settled',aborted:false})
`, { mode: 0o700 })
  const cli = async (...args: string[]) => (await exec(process.execPath, ['scripts/evaluations/compare.ts', ...args], { cwd: root, env })).stdout.trim()
  const dir = join(root, 'local/evaluations')
  const digest = await cli('--snapshot')
  assert.match(digest, /^[a-f0-9]{64}$/)
  const snapshot = join(dir, `${digest}.json`)
  const old = new Date('2000-01-01')
  await utimes(snapshot, old, old)
  const output = async (...args: string[]) => {
    const path = (await cli('offline/test', ...args)).split('\n')[0].replace('Private evidence: ', '')
    const report = JSON.parse(await readFile(join(path, 'summary.json'), 'utf8'))
    const blind = await readFile(join(path, 'blind.json'), 'utf8')
    assert.doesNotMatch(blind, /offline\/test|secret-id|"side"|"digest"|"verdict"/)
    return { path, report, pairs: JSON.parse(blind) }
  }
  const { path, report, pairs } = await output('--ablate', 'text:investigate:2', '2')
  assert.equal(pairs.length, 2)
  assert.equal(report.stats.base.passRate, null)
  assert.equal(report.stats.candidate.manual, 2)
  assert.deepEqual(report.stats.candidate.usage, { input: 20, output: 8, cacheRead: 4, cacheWrite: 2 })
  for (const row of report.summary) {
    assert.equal(pairs[row.trial - 1][row.label].answer, row.side === 'candidate' ? 'guided' : 'unguided')
    assert.equal(pairs[row.trial - 1].assertions.length, 3)
  }
  for (const file of await readdir(path)) await utimes(join(path, file), old, old)
  await cli('--snapshot')
  await assert.rejects(cli('offline/error', digest, 'trigger:investigate:1'), /Pi execution failed/)
  assert.ok(await pathExists(path))
  const partial = join(dir, 'comparison-000000')
  await mkdir(partial)
  const next = await output(digest, 'trigger:investigate:1,trigger:investigate:8')
  assert.equal(next.report.stats.candidate.passRate, 1)
  assert.equal(next.report.stats.candidate.toolCalls, 1)
  assert.equal(await pathExists(path), false)
  assert.ok(await pathExists(partial))
  assert.ok(await pathExists(snapshot))
})
