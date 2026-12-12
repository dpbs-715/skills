import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'

import { initSubmodules } from '../commands/init.ts'
import { syncSubmodules } from '../commands/sync.ts'
import { createGitRunner } from '../lib/git.ts'
import { validateSkills } from '../lib/validation.ts'

async function fixture(t: TestContext) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'vendor fixtures ')))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, 'repo')
  const source = join(base, 'upstream')
  const git = createGitRunner(root)
  const upstream = createGitRunner(source)
  for (const dir of [source, root]) {
    await mkdir(dir)
    const run = createGitRunner(dir)
    await run(['init', '-q', '-b', 'main'])
    await run(['config', 'user.name', 'Fixture'])
    await run(['config', 'user.email', 'fixture@example.invalid'])
    await run(['config', 'commit.gpgsign', 'false'])
  }
  const vendors = Object.fromEntries(['one', 'two'].map(name => [name, { source, skills: { [name]: name } }]))
  for (const name of Object.keys(vendors)) {
    const dir = join(source, 'skills', name)
    for (const sub of ['references', 'scripts', 'assets']) {
      await mkdir(join(dir, sub), { recursive: true })
      await writeFile(join(dir, sub, 'file'), Buffer.from([255, 0]))
    }
    await writeFile(join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: Check.\n---\n[Guide](references/file)\n`)
  }
  await writeFile(join(source, 'LICENSE.txt'), 'License')
  await writeFile(join(source, 'NOTICE'), 'Attribution')
  const commit = async () => {
    await upstream(['add', '.'])
    await upstream(['commit', '-qm', 'Fixture'])
    return upstream(['rev-parse', 'HEAD'])
  }
  const original = await commit()
  const options = { root, vendors }
  const runGit = (args: string[]) => git(['-c', 'protocol.file.allow=always', ...args])
  const init = () => initSubmodules({ ...options, runGit })
  assert.deepEqual((await init()).map(result => result.status), ['added', 'added'])
  await git(['commit', '-qm', 'Lock both sources'])
  assert.deepEqual((await init()).map(result => result.status), ['exists', 'exists'])
  const validate = () => validateSkills({ ...options, installableSkills: ['one', 'two'], localSkillSources: [], agentOnlySkills: [] })
  const lock = (name: string) => git(['rev-parse', `:vendor/${name}`])
  const head = (name: string) => git(['-C', `vendor/${name}`, 'rev-parse', 'HEAD'])
  const output = (path: string) => join(root, 'generated', path)
  return { ...options, options, original, commit, git, head, lock, source, output, validate }
}

test('offline full and incremental sync; explicit update stages only the requested fast-forward', async (t) => {
  const { options, original, commit, git, head, lock, source, output, validate } = await fixture(t)
  await writeFile(join(source, 'NOTICE'), 'Updated')
  const latest = await commit()
  const offline = async (args: string[]) => {
    assert.ok(!args.some(arg => ['fetch', '--remote', 'pull', 'add'].includes(arg)))
    return git(args)
  }
  assert.deepEqual((await syncSubmodules({ ...options, runGit: offline })).map(row => row.status), ['synced', 'synced'])
  const unchanged = await stat(output('two/SYNC.md'))
  const oldInfo = await readFile(output('one/SYNC.md'))
  assert.equal((await syncSubmodules({ ...options, runGit: offline, vendor: 'one' }))[0].status, 'synced')
  assert.deepEqual(await readFile(output('one/SYNC.md')), oldInfo)
  assert.equal(await head('one'), original)
  assert.equal((await validate()).ok, true)
  const [update] = await syncSubmodules({ ...options, vendor: 'one', mode: 'update' })
  assert.equal(update.status, 'synced', update.message)
  assert.ok(update.message.includes(`${original} -> ${latest}`))
  assert.equal(await lock('one'), latest)
  assert.equal(await head('one'), latest)
  assert.equal(await readFile(output('one/NOTICE.md'), 'utf8'), 'Updated')
  assert.equal(await lock('two'), original)
  assert.equal(await head('two'), original)
  assert.equal((await stat(output('two/SYNC.md'))).ino, unchanged.ino)
  assert.equal(await git(['diff', '--cached', '--name-only']), 'vendor/one')
  await syncSubmodules({ ...options, runGit: offline })
  assert.equal((await validate()).ok, true)
  assert.ok((await readFile(output('one/SYNC.md'), 'utf8')).includes(latest))
})

test('one dirty dependency does not block another; failed publication rolls back checkout, lock and files', async (t) => {
  const { options, root, source, commit, original, lock, git, head, output } = await fixture(t)
  await syncSubmodules(options)
  const draft = join(root, 'vendor/one/skills/one/draft')
  await writeFile(draft, 'private')
  await writeFile(join(source, 'NOTICE'), 'New')
  const latest = await commit()
  for (const mode of ['sync', 'update'] as const) {
    const results = await syncSubmodules({ ...options, mode })
    assert.equal(results[0].status, 'failed')
    assert.match(results[0].message, /Local changes/)
    assert.equal(results[1].status, 'synced')
    assert.equal(await lock('one'), original)
    assert.equal(await readFile(draft, 'utf8'), 'private')
  }
  assert.equal(await lock('two'), latest)
  await rm(draft)
  const [result] = await syncSubmodules({ ...options, vendor: 'one', mode: 'update', runGit: async args => {
    if (args[0] === 'add') throw new Error('test index write failure')
    return git(args)
  } })
  assert.match(result.message, /index write failure; restored/)
  assert.equal(await head('one'), original)
  assert.equal(await lock('one'), original)
  assert.equal(await readFile(output('one/NOTICE.md'), 'utf8'), 'Attribution')
})

test('a clean sparse checkout cannot silently publish a bundle missing tracked scripts', async t => {
  const { options, git, validate, output } = await fixture(t)
  await syncSubmodules(options)
  await git(['-C', 'vendor/one', 'sparse-checkout', 'set', '--cone', 'skills/one/references', 'skills/one/assets'])
  assert.equal(await git(['-C', 'vendor/one', 'status', '--porcelain']), '')
  const [result] = await syncSubmodules({ ...options, vendor: 'one' })
  assert.equal(result.status, 'failed')
  assert.match(result.message, /Sparse checkout omits vendor\/one\/skills\/one\/scripts\/file/)
  assert.ok((await validate()).issues.some(issue => issue.message.includes('Sparse checkout omits')))
  assert.deepEqual(await readFile(output('one/scripts/file')), Buffer.from([255, 0]))
})

test('an upstream metadata error preserves the last good bundle, checkout and gitlink', async t => {
  const { options, source, commit, original, head, lock, output } = await fixture(t)
  await syncSubmodules(options)
  const good = await readFile(output('one/SKILL.md'))
  await writeFile(join(source, 'skills/one/SKILL.md'), '---\nname: renamed\ndescription: Fixture.\n---\n')
  await commit()
  const [result] = await syncSubmodules({ ...options, vendor: 'one', mode: 'update' })
  assert.equal(result.status, 'failed')
  assert.match(result.message, /SKILL.md: .*expected one, got renamed/)
  assert.equal(await head('one'), original)
  assert.equal(await lock('one'), original)
  assert.deepEqual(await readFile(output('one/SKILL.md')), good)
})

test('sync follows a changed parent pin offline but leaves an unpublished local commit untouched', async t => {
  const { options, source, commit, original, git, head, lock, validate } = await fixture(t)
  await writeFile(join(source, 'NOTICE'), 'Updated')
  const latest = await commit()
  await syncSubmodules({ ...options, vendor: 'one', mode: 'update' })
  assert.equal(await head('one'), latest)
  await git(['restore', '--staged', '--', 'vendor/one'])
  assert.equal(await lock('one'), original)
  assert.ok((await validate()).issues.some(issue => issue.code === 'unlocked-vendor'))
  const [reset] = await syncSubmodules({ ...options, vendor: 'one' })
  assert.equal(reset.status, 'synced', reset.message)
  assert.equal(await head('one'), original)
  await git(['-C', 'vendor/one', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-qm', 'Private'])
  const privateHead = await head('one')
  for (const mode of ['sync', 'update'] as const) {
    const [result] = await syncSubmodules({ ...options, mode, vendor: 'one' })
    assert.equal(result.status, 'failed')
    assert.equal(await head('one'), privateHead)
    assert.equal(await lock('one'), original)
  }
})

test('read-only vendor validation detects missing resources, links, metadata, notices, provenance and leftovers', async (t) => {
  const { options, output, validate, root, git } = await fixture(t)
  await syncSubmodules(options)
  for (const path of ['scripts/file', 'references/file', 'assets/file', 'LICENSE.md']) await rm(output(`one/${path}`))
  for (const path of ['NOTICE.md', 'SYNC.md', 'retired.txt']) await writeFile(output(`one/${path}`), 'stale')
  await writeFile(output('two/SKILL.md'), '---\nname: wrong\ndescription: []\n---\n`assets/demo.jpg`')
  await rm(join(root, 'vendor/two/skills/two/SKILL.md'))
  const before = await git(['status', '--porcelain'])
  const result = await validate()
  assert.equal(result.ok, false)
  assert.equal(result.issues.filter(issue => issue.code === 'missing-generated-resource').length, 4)
  for (const code of ['dirty-vendor', 'invalid-vendor', 'skill-name-mismatch', 'invalid-frontmatter-field', 'invalid-sync-info', 'stale-generated-resource', 'unexpected-generated-resource', 'missing-markdown-reference'])
    assert.ok(result.issues.some(issue => issue.code === code), code)
  assert.equal(await git(['status', '--porcelain']), before)
  assert.equal(await readFile(output('one/SYNC.md'), 'utf8'), 'stale')
  await assert.rejects(readFile(output('one/assets/file')), /ENOENT/)
})
