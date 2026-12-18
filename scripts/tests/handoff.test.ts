import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { promisify } from 'node:util'
import { handoff } from '../lib/handoffs.ts'
import { saveWorkspace } from '../lib/projectWorkspaces.ts'
import { pathExists, repoRoot } from '../lib/utils.ts'

const exec = promisify(execFile)
const input = { goal: 'Fix duplicate orders', progress: 'API guard added', decisions: 'No schema change', verification: 'Unit test passed', next: 'Check the web client' }
const day = 86_400_000
const start = Date.parse('2026-01-01T12:00:00Z')

async function git(cwd: string, ...args: string[]) {
  return (await exec('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd })).stdout.trim()
}

function savedRecord(result: Awaited<ReturnType<typeof handoff>>) {
  assert.ok('path' in result && 'expired' in result)
  return result
}

function restoredRecord(result: Awaited<ReturnType<typeof handoff>>) {
  assert.ok('mode' in result)
  return result
}

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'handoff test ')))
  t.after(() => rm(root, { force: true, recursive: true }))
  const api = join(root, 'backend', 'shop')
  const web = join(root, 'frontend', 'shop')
  for (const dir of [api, web]) {
    await mkdir(join(dir, 'src'), { recursive: true })
    await git(dir, 'init', '-q', '-b', 'main')
    await writeFile(join(dir, 'src/order file.txt'), 'original')
    await git(dir, 'add', 'src')
    await git(dir, 'commit', '-qm', 'initial')
  }
  const scope = { root, cwd: api, now: start }
  const map = { name: 'store', projects: { api: { path: api }, web: { path: web, uses: ['api'] } } }
  const save = (id: string, now = start, paused = false) => handoff({ action: 'save', id, input, paused }, { ...scope, now }).then(savedRecord)
  return { root, api, web, map, scope, save, storage: join(root, 'local/handoffs') }
}

test('standalone handoffs isolate namesakes, share worktree identity and keep read operations read-only', async t => {
  const { root, api, web, scope, save, storage } = await fixture(t)
  for (const action of ['list', 'resume', 'continue', 'done'] as const) {
    const result = await handoff({ action }, scope)
    assert.deepEqual(result.tasks, [])
  }
  assert.equal(await pathExists(storage), false)
  const record = await save('order')
  assert.ok(record.path)
  assert.equal((await lstat(record.path)).mode & 0o077, 0)
  const text = await readFile(record.path, 'utf8')
  assert.match(text, /## Verification\n\nUnit test passed/)
  assert.deepEqual((await handoff({ action: 'list' }, { root, cwd: web })).tasks, [])
  const feature = join(root, 'feature')
  await git(api, 'worktree', 'add', '-qb', 'feature', feature)
  const result = await handoff({ action: 'continue' }, { root, cwd: join(feature, 'src') }).then(restoredRecord)
  assert.equal(result.project, record.project)
  assert.equal(result.mode, 'continue')
  assert.deepEqual(result.repositories[0].changes, ['checkout', 'branch'])
  assert.equal(await readFile(record.path, 'utf8'), text)
  assert.equal(await git(feature, 'branch', '--show-current'), 'feature')
})

test('different workspace members see one task and report Git drift, deleted files and missing members', async t => {
  const { root, api, web, map, scope, save } = await fixture(t)
  await saveWorkspace(map, { root })
  const source = join(api, 'src/order file.txt')
  await writeFile(source, 'staged')
  await git(api, 'add', 'src')
  await writeFile(source, 'unstaged')
  await writeFile(join(api, '.env'), 'PASSWORD=not-for-checkpoints')
  await rm(join(web, 'src/order file.txt'))
  const record = await save('order')
  assert.equal(record.path, join(root, 'local/handoffs/store/order.md'))
  assert.doesNotMatch(await readFile(record.path, 'utf8'), /PASSWORD|not-for-checkpoints|\.env/)
  const resume = () => handoff({ action: 'resume' }, { root, cwd: web }).then(restoredRecord)
  const initial = await resume()
  assert.equal(initial.id, 'order')
  assert.equal(initial.mode, 'resume')
  const now = initial.repositories[0].now
  assert.ok(now?.state === 'git')
  assert.deepEqual([now.staged, now.unstaged, now.untracked], [1, 1, 1])
  assert.ok(initial.repositories[1].now?.state === 'git')
  assert.equal(initial.repositories[1].now.unstaged, 1)
  await writeFile(source, 'different content, still unstaged')
  const changed = await resume()
  assert.deepEqual(changed.repositories[0].changes, ['working tree or index'])
  await git(api, 'commit', '-qm', 'change base')
  const committed = await resume()
  assert.ok(committed.repositories[0].changes.includes('HEAD'))
  await rm(api, { recursive: true })
  const missing = await resume()
  assert.deepEqual(missing.repositories[0].changes, ['current: unavailable'])
  assert.equal((await handoff({ action: 'list' }, { ...scope, cwd: web })).tasks?.length, 1)
})

test('ambiguous maps and tasks require selection; re-saving replaces only the expected revision', async t => {
  const { root, scope, map, storage } = await fixture(t)
  await saveWorkspace(map, { root })
  await saveWorkspace({ ...map, name: 'another' }, { root })
  const request = { action: 'save', id: 'one', input } as const
  await assert.rejects(handoff(request, scope), /--workspace/)
  await assert.rejects(handoff(request, { ...scope, workspace: 'missing' }), /--workspace/)
  assert.equal(await pathExists(storage), false)
  const selected = { ...scope, workspace: 'store' }
  const saved = await handoff(request, selected).then(savedRecord)
  const next = { ...request, expected: saved.revision, input: { ...input, progress: 'Both sides done' } }
  const results = await Promise.allSettled([handoff(next, selected), handoff(next, selected)])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  await assert.rejects(handoff(next, selected), /changed/)
  assert.deepEqual(await readdir(join(storage, 'store')), ['one.md'])
  const content = await readFile(saved.path, 'utf8')
  assert.match(content, /Both sides done/)
  assert.doesNotMatch(content, /API guard added/)
  await handoff({ ...request, id: 'two', paused: true }, selected)
  for (const action of ['resume', 'continue', 'done'] as const) {
    const choice = await handoff({ action }, selected)
    assert.equal(choice.status, 'select-task')
    assert.deepEqual(choice.tasks?.map(t => t.id), ['one', 'two'])
  }
  assert.deepEqual((await handoff({ action: 'list' }, { ...scope, workspace: 'another' })).tasks, [])
  assert.equal((await handoff({ action: 'resume', id: 'two' }, selected).then(restoredRecord)).state, 'paused')
})

test('expiry uses completion time, not age or reads, and skips changed, unrelated and linked records', async t => {
  const { scope, save, storage } = await fixture(t)
  const later = { ...scope, now: start + 90 * day }
  const cutoff = { ...scope, now: later.now + 30 * day }
  const past = { ...scope, now: cutoff.now + 1 }
  const old = await save('old')
  const dir = join(storage, old.project)
  await save('edited')
  await save('still-open')
  await save('paused', start, true)
  await save('recent')
  for (const id of ['old', 'edited']) await handoff({ action: 'done', id }, later)
  const edited = join(dir, 'edited.md')
  await writeFile(edited, 'manual note', { flag: 'a' })
  await symlink(old.path, join(dir, 'linked.md'))
  await writeFile(join(dir, 'unknown.md'), 'not a handoff')
  assert.equal((await handoff({ action: 'done', id: 'old' }, cutoff)).status, 'already-done')
  assert.deepEqual((await save('at-boundary', cutoff.now)).expired, [])
  assert.equal((await handoff({ action: 'resume', id: 'old' }, past).then(restoredRecord)).state, 'done')
  await assert.rejects(handoff({ action: 'continue', id: 'old' }, past), /Completed/)
  await assert.rejects(handoff({ action: 'save', id: 'old', input }, past), /completed/)
  const result = await handoff({ action: 'list', all: true }, past)
  assert.deepEqual(result.skipped, ['edited.md', 'linked.md', 'unknown.md'])
  assert.ok(await pathExists(old.path))
  const done = await handoff({ action: 'done', id: 'recent' }, past).then(savedRecord)
  assert.deepEqual(done.expired, ['old'])
  assert.equal(await pathExists(old.path), false)
  assert.equal((await lstat(join(dir, 'linked.md'))).isSymbolicLink(), true)
  assert.ok(await pathExists(edited))
  assert.deepEqual((await handoff({ action: 'list' }, past)).tasks?.map(t => t.id), ['at-boundary', 'paused', 'still-open'])
  assert.deepEqual((await save('new', past.now + 31 * day)).expired, ['recent'])
})

test('rejects unsafe IDs, credentials, duplicate creates, linked paths and stale deletion', async t => {
  const { root, scope, save, storage } = await fixture(t)
  await assert.rejects(save('../bad'), /task ID/)
  await assert.rejects(handoff({ action: 'save', id: 'test', input: { ...input, transcript: 'text' } }, scope), /Unsupported/)
  await assert.rejects(handoff({ action: 'save', id: 'test', input: { ...input, next: 'token=example' } }, scope), /credentials/)
  assert.equal(await pathExists(storage), false)
  await mkdir(join(root, 'local'))
  await symlink(root, storage, 'dir')
  await assert.rejects(save('test'), /symlink/)
  await rm(storage)
  const saved = await save('test')
  assert.ok(saved.path && saved.revision)
  await assert.rejects(save('test'), /expected/)
  const extra = join(root, 'linked')
  await link(saved.path, extra)
  await assert.rejects(handoff({ action: 'delete', id: 'test', expected: saved.revision }, scope), /linked/)
  await rm(extra)
  await assert.rejects(handoff({ action: 'delete', id: 'test', expected: 'stale' }, scope), /changed/)
  await handoff({ action: 'delete', id: 'test', expected: saved.revision }, scope)
  assert.equal(await pathExists(saved.path), false)
  assert.equal(await readFile(join(scope.cwd, 'src/order file.txt'), 'utf8'), 'original')
})

test('handoff CLI shares an explicit project across separate client processes without a live model', async t => {
  const { root, api, web, map } = await fixture(t)
  await saveWorkspace(map, { root })
  for (const path of ['scripts', 'agents', 'package.json', 'meta.template.ts'])
    await cp(join(repoRoot(), path), join(root, path), { recursive: true, filter: path => path !== join(repoRoot(), 'scripts/tests') })
  await symlink(join(repoRoot(), 'node_modules'), join(root, 'node_modules'), 'dir')
  const cli = (cwd: string, ...args: string[]) => {
    const result = exec(process.execPath, [join(root, 'scripts/skills.ts'), 'handoff', ...args, '--cwd', cwd], { cwd: root })
    result.child.stdin?.end(args[0] === 'save' ? JSON.stringify(input) : '')
    return result.then(({ stdout }) => JSON.parse(stdout))
  }
  const saved = await cli(api, 'save', 'order', '--input', '-')
  const restored = await cli(web, 'resume')
  assert.equal(restored.revision, saved.revision)
  assert.equal((await cli(web, 'continue')).mode, 'continue')
  await assert.rejects(cli(web, 'delete', 'order', '--expected', saved.revision), /Usage/)
  assert.equal((await cli(web, 'done')).state, 'done')
  assert.deepEqual((await cli(api, 'list')).tasks, [])
  assert.equal((await cli(api, 'list', '--all')).tasks[0].state, 'done')
})
