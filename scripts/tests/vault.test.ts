import assert from 'node:assert/strict'
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { releases } from '../commands/release.ts'
import { addVaultNote, searchVault } from '../lib/vault.ts'
import { pathExists } from '../lib/utils.ts'

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'knowledge vault '))
  t.after(() => rm(root, { force: true, recursive: true }))
  const vault = join(root, 'knowledge')
  async function save(path: string, text: string) {
    const file = join(vault, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, text)
    return file
  }
  return { root, vault, save, cache: join(root, 'local/knowledge/index.json') }
}

test('search ranks aliases above body, filters by project and category, and refreshes edits, moves and removals', async t => {
  const { root, vault, save, cache } = await fixture(t)
  const path = 'context/projects/demo/features/order.md'
  await save(path, '---\naliases: [采购订单]\nsummary: Check submit\ntags: [orders]\n---\n# Purchase\n\nHTTP 409')
  const personal = await save('personal/tools/按钮.md', '# 按钮\n\n采购订单')
  await save('context/projects/demo2/features/order.md', '# Other\n\n采购订单')
  const query = '采购订单'
  const rows = await searchVault({ root, query, readOnly: true })
  assert.equal(rows[0].path, path)
  assert.equal(await pathExists(cache), false)
  await searchVault({ root })
  const index = await lstat(cache)
  assert.equal((await searchVault({ root, project: 'demo', query: '采购订单 http', tag: 'orders' })).length, 1)
  assert.equal((await searchVault({ root, category: 'tools' }))[0].title, '按钮')
  await searchVault({ root })
  assert.equal((await lstat(cache)).ino, index.ino)
  await writeFile(personal, '键盘输入')
  assert.equal((await searchVault({ root, query: '键盘' })).length, 1)
  const moved = join(vault, 'personal/tools/键盘.md')
  await rename(personal, moved)
  assert.equal((await searchVault({ root, scope: 'personal' }))[0].path, 'personal/tools/键盘.md')
  await rm(moved)
  assert.equal((await searchVault({ root, query: '键盘' })).length, 0)
  await writeFile(cache, 'not JSON')
  assert.equal((await searchVault({ root })).length, 2)
  await rm(cache)
  assert.equal((await searchVault({ root, query })).length, 2)
})

test('project queries skip unrelated notes and still report malformed notes in the selected project', async t => {
  const { root, save, cache } = await fixture(t)
  const invalid = '---\ntags: invalid\n---\n# Invalid'
  const path = 'context/projects/shop/features/orders.md'
  await save(path, '# Orders')
  await save('personal/tools/bad.md', invalid)
  await save('context/infrastructure/bad.md', invalid)
  await save('context/projects/shop2/bad.md', invalid)
  const results = await searchVault({ root, project: 'shop', query: 'orders', readOnly: true })
  assert.deepEqual(results.map(note => note.path), [path])
  assert.deepEqual(await searchVault({ root, scope: 'context', category: 'projects', project: 'shop' }), results)
  assert.deepEqual(await searchVault({ root, project: 'missing' }), [])
  assert.deepEqual(await searchVault({ root, project: 'shop', category: 'infrastructure' }), [])
  assert.equal(await pathExists(cache), false)
  await assert.rejects(searchVault({ root, project: 'shop2' }), /shop2\/bad\.md: expected a list/)
  await assert.rejects(searchVault({ root, rebuild: true }), /personal\/tools\/bad\.md/)
})

test('project source lookup matches exact references once, including old paths and symbols, without writes', async t => {
  const { root, save, vault, cache } = await fixture(t)
  const order = 'context/projects/shop/features/order.md'
  const policy = 'context/projects/shop/decisions/rounding.md'
  const file = 'web:src/Old Order.vue'
  const symbol = 'api:roundTotal'
  await save(order, `---\nsources: ["${file}", "${symbol}"]\ntags: [orders]\n---\n# Orders`)
  await save(policy, `---\nsources: "${symbol}"\n---\n# Rounding`)
  await save('context/projects/shop/other.md', `---\nsources: [app:src/Old Order.vue, api:roundTotals]\n---\n${file}`)
  await save('context/projects/shop2/features/order.md', `---\nsources: ["${file}"]\n---\n# Another shop`)
  await save('personal/tools/bad.md', '---\ntags: invalid\n---')
  const options = { root, project: 'shop', sources: [file, symbol, file] }
  const matches = await searchVault(options)
  assert.deepEqual(matches.map(note => note.path), [policy, order])
  assert.deepEqual((await searchVault({ ...options, tag: 'orders' })).map(note => note.path), [order])
  assert.deepEqual(await searchVault({ ...options, sources: ['web:src/New Order.vue'] }), [])
  await assert.rejects(searchVault({ root, sources: [file] }), /--project/)
  await assert.rejects(searchVault({ ...options, scope: 'life' }), /project/)
  assert.equal(await pathExists(cache), false)
  assert.equal(await pathExists(join(vault, 'context/projects/shop/INDEX.md')), false)
})

test('source lookup ignores surrounding whitespace but preserves case and internal spaces', async t => {
  const { root } = await fixture(t)
  const source = '  web:src/Old  Order.vue\t'
  const path = await addVaultNote({
    root, slug: 'context/projects/shop/orders', summary: 'Orders', tags: ['orders'], sources: [source],
  })
  const paths = async (value: string) =>
    (await searchVault({ root, project: 'shop', sources: [value] })).map(note => note.path)
  assert.deepEqual(await paths(source), [path])
  assert.deepEqual(await paths('web:src/Old  Order.vue'), [path])
  assert.deepEqual(await paths('web:src/Old Order.vue'), [])
  assert.deepEqual(await paths('web:src/old  Order.vue'), [])
})

test('directory filters see live edits without replacing the full index or navigation', async t => {
  const { root, save, vault, cache } = await fixture(t)
  const path = 'context/projects/shop/orders.md'
  await save(path, '# Before')
  await save('personal/tools/git.md', '# Git')
  await save('personal/life/travel.md', '# Trip')
  await searchVault({ root })
  const home = join(vault, '首页.md')
  const original = await readFile(cache, 'utf8')
  const navigation = await readFile(home, 'utf8')
  await save(path, '# After')
  await save('personal/other/bad.md', '---\ntags: invalid\n---')
  assert.equal((await searchVault({ root, project: 'shop' }))[0].title, 'After')
  assert.equal((await searchVault({ root, scope: 'context' }))[0].title, 'After')
  assert.equal((await searchVault({ root, category: 'tools' }))[0].title, 'Git')
  assert.deepEqual(await searchVault({ root, category: 'life' }), [])
  assert.deepEqual(await searchVault({ root, scope: 'personal', category: '../context' }), [])
  assert.equal(await readFile(cache, 'utf8'), original)
  assert.equal(await readFile(home, 'utf8'), navigation)
  await writeFile(cache, Buffer.from([0xff]))
  assert.equal((await searchVault({ root, project: 'shop', readOnly: true }))[0].title, 'After')
  await assert.rejects(searchVault({ root, readOnly: true }), /expected UTF-8/)
})

test('private life notes never enter ordinary retrieval, generated navigation or persistent cache', async t => {
  const { root, save, vault, cache } = await fixture(t)
  await save('personal/life/travel/private.md', '# private travel')
  await save('personal/.hidden/note.md', 'hidden')
  const home = await save('首页.md', 'custom\n<!-- knowledge:begin -->\nold\n<!-- knowledge:end -->\nfooter')
  await addVaultNote({ root, slug: 'personal/tools/git/常用命令', tags: ['commands'], aliases: ['Git'] })
  assert.match(await readFile(home, 'utf8'), /^custom\n[\s\S]*常用命令[\s\S]*footer$/)
  assert.match(await readFile(join(vault, 'personal/常用命令导航.md'), 'utf8'), /tools\/git/)
  assert.equal((await searchVault({ root, scope: 'personal' })).length, 1)
  assert.equal((await searchVault({ root, scope: 'life' }))[0].title, 'private travel')
  for (const file of [home, cache, join(vault, 'personal/INDEX.md')]) assert.doesNotMatch(await readFile(file, 'utf8'), /private travel|hidden/)
  await writeFile(home, 'mine only')
  await searchVault({ root, rebuild: true })
  assert.equal(await readFile(home, 'utf8'), 'mine only')
})

test('ambiguous navigation and symlinks do not overwrite private files or publish a stale index', async t => {
  const { root, save, vault, cache } = await fixture(t)
  await save('personal/tools/例子.md', '# Sample')
  const text = 'custom\n<!-- knowledge:begin -->\nunfinished'
  const home = await save('首页.md', text)
  await assert.rejects(searchVault({ root }), /Ambiguous navigation/)
  assert.equal(await readFile(home, 'utf8'), text)
  assert.equal(await pathExists(cache), false)
  await rm(home)
  const other = await save('.obsidian/private.md', 'private')
  await symlink(other, home)
  await assert.rejects(searchVault({ root }), /linked/)
  assert.equal(await readFile(other, 'utf8'), 'private')
  await rm(home)
  await symlink(other, join(vault, 'personal/tools/leak.md'))
  assert.equal((await searchVault({ root, query: 'private' })).length, 0)
  await rm(cache)
  await symlink(other, cache)
  await assert.rejects(searchVault({ root }), /linked/)
  assert.equal(await readFile(other, 'utf8'), 'private')
})

test('safe concurrent note writes require context metadata and preserve existing files', async t => {
  const { root, vault } = await fixture(t)
  const options = { root, slug: 'context/projects/demo/features/order', tags: ['order'] }
  await assert.rejects(addVaultNote(options), /require/)
  const complete = { ...options, sources: ['web:orders'], summary: 'Order submission' }
  const results = await Promise.allSettled([addVaultNote(complete), addVaultNote(complete)])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.match(await readFile(join(vault, 'context/projects/demo/INDEX.md'), 'utf8'), /features\/order/)
  await assert.rejects(addVaultNote({ ...complete, slug: 'personal/../outside' }), /Invalid/)
  await symlink(root, join(vault, 'context/link'), 'dir')
  await assert.rejects(addVaultNote({ ...complete, slug: 'context/link/outside' }), /symlink/)
  assert.equal(await pathExists(join(root, 'outside.md')), false)
  await assert.rejects(addVaultNote({ ...complete, slug: 'context/projects/demo/INDEX' }), /reserved/)
})

test('release history prunes only expired superseded rows, updates by identity and preserves holds', async t => {
  const { root } = await fixture(t)
  const now = Date.parse('2026-03-31T12:00:00Z')
  const base = { at: '2026-03-01T11:59:59Z', version: 'v1', services: ['api'], status: 'superseded', rollback: [], pendingCleanup: [], audit: false }
  const write = (id: string, extra = {}) => releases('shop-test', { root, now: now - 10000, input: JSON.stringify({ ...base, id, ...extra }) })
  await write('expired')
  await write('edge', { at: '2026-03-01T12:00:00Z' })
  await write('rollback', { rollback: ['/backup'] })
  await write('cleanup', { pendingCleanup: ['/tmp/file'] })
  await write('audit', { audit: true })
  for (const status of ['current', 'failed', 'pending', 'unknown', 'rolled-back']) await write(status, { status })
  assert.deepEqual((await releases('shop-test', { root, now, cleanup: true })).expired, ['expired'])
  assert.equal((await releases('shop-test', { root })).rows.length, 10)
  const input = JSON.stringify({ ...base, id: 'cleanup', pendingCleanup: [] })
  const result = await releases('shop-test', { root, now, input })
  assert.deepEqual(result.expired, ['expired', 'cleanup'])
  assert.equal(result.rows.length, 8)
  await assert.rejects(write('current', { version: 'v2' }), /different release/)
  await assert.rejects(releases('../outside', { root, input }), /Invalid SSH alias/)
  const dir = join(root, 'local/server-ops/releases')
  assert.deepEqual(await readdir(dir), ['shop-test.jsonl'])
  const path = join(dir, 'shop-test.jsonl')
  await writeFile(path, 'malformed')
  await assert.rejects(write('new'), /Invalid release/)
  assert.equal(await readFile(path, 'utf8'), 'malformed')
  await symlink(path, join(dir, 'other.jsonl'))
  await assert.rejects(releases('other', { root, input }), /linked/)
})
