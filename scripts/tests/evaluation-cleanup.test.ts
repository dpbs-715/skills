import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { cleanupEvaluations, cleanupOptions } from '../evaluations/cleanup.ts'
import { hash, resultFile } from '../evaluations/storage.ts'
import { pathExists } from '../lib/utils.ts'

const now = Date.parse('2026-03-31T12:00:00Z')
const cutoff = new Date('2026-03-01T12:00:00Z')
const old = new Date(cutoff.getTime() - 1000)

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'eval-retention-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const dir = join(root, 'local/evaluations')
  const clean = (yes = false) => cleanupEvaluations(root, { now, yes })
  async function comparison(id: string, date = old, legacy = false) {
    const path = join(dir, `comparison-${id}`)
    await mkdir(path, { recursive: true })
    const name = 'submit:22:open'
    const summary = []
    for (const side of ['base', 'candidate'] as const) {
      const row = { name, trial: 1, side, verdict: 'manual' }
      summary.push(row)
      await writeFile(join(path, resultFile(name, 1, side)), JSON.stringify(row))
    }
    if (!legacy) await writeFile(join(path, 'blind.json'), '[]')
    await writeFile(join(path, 'summary.json'), JSON.stringify({ model: 'offline/test', sha: 'a'.repeat(40), summary, ...(!legacy && { format: 1 }) }))
    for (const file of await readdir(path)) await utimes(join(path, file), date, date)
    return path
  }
  return { root, dir, clean, comparison }
}

test('cleanup is read-only by default and uses a strict 30-day cutoff for both report formats', async t => {
  const { dir, clean, comparison } = await setup(t)
  assert.deepEqual(await clean(), [])
  assert.equal(await pathExists(dir), false)
  await comparison('old001')
  await comparison('old002', old, true)
  await comparison('exact0', cutoff)
  await comparison('recent', new Date(now))
  const names = ['comparison-old001', 'comparison-old002']
  const initial = await readdir(dir)
  assert.deepEqual((await clean()).sort(), names)
  assert.deepEqual(await readdir(dir), initial)
  assert.deepEqual((await clean(true)).sort(), names)
  assert.deepEqual((await readdir(dir)).sort(), ['comparison-exact0', 'comparison-recent'])
  assert.deepEqual(await clean(true), [])
})

test('cleanup leaves incomplete, malformed, extended, linked and recently edited comparisons intact', async t => {
  const { dir, clean, comparison } = await setup(t)
  await rm(join(await comparison('active'), 'summary.json'))
  const partial = await comparison('part01')
  await rm(join(partial, resultFile('submit:22:open', 1, 'candidate')))
  const extra = join(await comparison('extra1'), 'notes.txt')
  await writeFile(extra, 'personal notes')
  await utimes(extra, old, old)
  const invalid = join(await comparison('broken'), 'summary.json')
  await writeFile(invalid, '{')
  await utimes(invalid, old, old)
  const linked = join(await comparison('link01'), 'blind.json')
  await rm(linked)
  await symlink(extra, linked)
  await symlink(partial, join(dir, 'comparison-link02'), 'dir')
  await utimes(join(await comparison('edited'), 'blind.json'), new Date(now), new Date(now))
  await comparison('not-owned')
  assert.deepEqual(await clean(true), [])
  assert.equal(await readFile(extra, 'utf8'), 'personal notes')
  assert.equal((await readdir(dir)).length, 8)
})

test('old snapshots require the exact verified digest and a separate explicit confirmation', async t => {
  const { root, dir, clean, comparison } = await setup(t)
  await comparison('result')
  const contents = JSON.stringify({ 'skills/commit/SKILL.md': 'instructions' })
  const id = hash(contents)
  const path = join(dir, `${id}.json`)
  await writeFile(path, contents)
  await utimes(path, old, old)
  await clean(true)
  assert.deepEqual(await cleanupEvaluations(root, cleanupOptions(['--snapshot', id])), [`${id}.json`])
  assert.equal(await readFile(path, 'utf8'), contents)
  await writeFile(path, 'changed')
  const options = cleanupOptions(['--snapshot', id, '--yes'])
  await assert.rejects(cleanupEvaluations(root, options), /Changed evaluation snapshot/)
  await rm(path)
  const original = join(root, 'outside')
  await writeFile(original, contents)
  await symlink(original, path)
  await assert.rejects(cleanupEvaluations(root, options), /regular snapshot/)
  await rm(path)
  await writeFile(path, contents)
  await cleanupEvaluations(root, options)
  assert.equal(await pathExists(path), false)
  assert.equal(await readFile(original, 'utf8'), contents)
  for (const args of [['--snapshot'], ['--snapshot', '../bad'], ['--all'], ['--yes', '--yes']])
    assert.throws(() => cleanupOptions(args), /Usage/)
})

test('cleanup never follows a linked local or evaluations directory', async t => {
  const { root, clean } = await setup(t)
  const local = join(root, 'local')
  await symlink(root, local, 'dir')
  await assert.rejects(clean(true), /symlink/)
  await rm(local)
  await mkdir(local)
  await symlink(root, join(local, 'evaluations'), 'dir')
  await assert.rejects(clean(true), /symlink/)
})
