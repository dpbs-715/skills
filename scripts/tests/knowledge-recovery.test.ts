import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { promisify } from 'node:util'
import { addKnowledgeNote, listKnowledgeNotes, migrateKnowledge, reindexKnowledge } from '../lib/knowledge.ts'

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'knowledge-recovery-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const index = join(root, 'knowledge/INDEX.md')
  const notes = join(root, 'knowledge/notes')
  await mkdir(notes, { recursive: true })
  return { root, index, notes }
}

test('10 processes add 100 distinct notes during rebuilds, with all metadata recoverable', async t => {
  const { root, index } = await fixture(t)
  await writeFile(index, '# My notes\n\nNavigation\n\n## Notes\n')
  const moduleUrl = new URL('../lib/knowledge.ts', import.meta.url).href
  const exec = promisify(execFile)
  const results = await Promise.allSettled(Array.from({ length: 10 }, (_, n) => exec(process.execPath, ['--input-type=module', '-e', `
    import { addKnowledgeNote, reindexKnowledge } from ${JSON.stringify(moduleUrl)}
    const root = process.argv[1]
    for (let j = 0; j < 10; j++) {
      const slug = 'note-${n}-' + j
      await addKnowledgeNote({root, slug, tags:[slug], summary:'summary ' + slug, whenToRead:'read ' + slug})
      if (j === 5) await reindexKnowledge({root})
    }
  `, root])))
  for (const result of results) if (result.status === 'rejected') throw result.reason
  const entries = await listKnowledgeNotes({ root })
  assert.equal(new Set(entries.map(entry => entry.slug)).size, 100)
  assert.equal(entries.length, 100)
  for (const entry of entries) {
    assert.deepEqual(entry.tags, [entry.slug])
    assert.equal(entry.summary, `summary ${entry.slug}`)
    assert.equal(entry.whenToRead, `read ${entry.slug}`)
  }
  assert.match(await readFile(index, 'utf8'), /Navigation/)
  await rm(index)
  assert.deepEqual(await reindexKnowledge({ root }), entries)
})

test('same-name writers never replace the first note and reindex honors metadata edits', async t => {
  const { root, notes } = await fixture(t)
  const results = await Promise.allSettled(['first', 'second'].map(tag => addKnowledgeNote({ root, slug: 'one', tags: [tag] })))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.deepEqual(await reindexKnowledge({ root }), [results.find(r => r.status === 'fulfilled')!.value])
  await writeFile(join(notes, 'one.md'), '---\nsummary: Corrected\ntags: []\n---\n# One\n\nBody')
  const [entry] = await reindexKnowledge({ root })
  assert.equal(entry.summary, 'Corrected')
  assert.deepEqual(entry.tags, [])
})

test('index recreation on add preserves old notes and distinguishes inline code from tags', async t => {
  const { root, index } = await fixture(t)
  const original = await addKnowledgeNote({ root, slug: 'old', summary: 'Run `pnpm test`', tags: ['ci'] })
  assert.deepEqual(await listKnowledgeNotes({ root }), [original])
  await rm(index)
  const added = await addKnowledgeNote({ root, slug: 'second', summary: 'Use `git`', tags: [] })
  assert.deepEqual(await listKnowledgeNotes({ root }), [original, added])
})

test('migration previews missing fields, backs up originals and leaves custom YAML and body intact', async t => {
  const { root, index, notes } = await fixture(t)
  const original = '\uFEFF---\r\n# private\r\nowner: me\r\ntags: [manual]\r\n---\r\n# Old\r\n'
  const file = join(notes, 'old.md')
  await writeFile(file, original)
  await writeFile(join(notes, 'plain.md'), '# Plain\n\nBody\n')
  await writeFile(index, '## Notes\n- [old](notes/old.md) — Old text `index`\n- [plain](notes/plain.md) — Plain text `saved`\n')
  assert.equal((await migrateKnowledge({ root })).plan.length, 2)
  assert.deepEqual(await readdir(root), ['knowledge'])
  assert.equal(await readFile(file, 'utf8'), original)
  const { backup } = await migrateKnowledge({ root, write: true })
  assert.ok(backup)
  assert.equal(await readFile(join(backup, 'notes/old.md'), 'utf8'), original)
  assert.equal(await readFile(file, 'utf8'), original.replace('# private', 'summary: Old text\r\n# private'))
  assert.deepEqual((await migrateKnowledge({ root })).plan, [])
  await rm(index)
  assert.deepEqual((await reindexKnowledge({ root })).map(e => [e.summary, e.tags]), [['Old text', ['manual']], ['Plain text', ['saved']]])
})

test('invalid UTF-8 stops preview and migration before replacing any note or creating lossy backups', async t => {
  const { root, notes, index } = await fixture(t)
  const bytes = Buffer.from([35, 32, 65, 10, 10, 72, 233, 10])
  const plain = join(notes, 'a.md')
  const bad = join(notes, 'z.md')
  await writeFile(plain, '# Plain\n')
  await writeFile(bad, bytes)
  await assert.rejects(migrateKnowledge({ root }), /z\.md.*UTF-8/)
  await assert.rejects(migrateKnowledge({ root, write: true }), /z\.md.*UTF-8/)
  assert.deepEqual(await readFile(bad), bytes)
  assert.equal(await readFile(plain, 'utf8'), '# Plain\n')
  assert.deepEqual(await readdir(root), ['knowledge'])
  await rm(bad)
  await writeFile(index, bytes)
  await assert.rejects(reindexKnowledge({ root }), /INDEX\.md.*UTF-8/)
  assert.deepEqual(await readFile(index), bytes)
})

test('add refuses an aliased note parent instead of writing outside the indexed tree', async t => {
  const { root, notes } = await fixture(t)
  const outside = join(root, 'outside')
  await mkdir(outside)
  await symlink(outside, join(notes, 'alias'), 'dir')
  await assert.rejects(addKnowledgeNote({ root, slug: 'alias/nested/one' }), /symlink/)
  assert.deepEqual(await readdir(outside), [])
  await rm(notes, { recursive: true })
  await symlink(outside, notes, 'dir')
  await assert.rejects(migrateKnowledge({ root, write: true }), /symlink/)
  await assert.rejects(addKnowledgeNote({ root, slug: 'one' }), /symlink/)
  assert.deepEqual(await readdir(outside), [])
})

test('migration accepts flow mappings without losing handwritten values or comments', async t => {
  const { root, notes } = await fixture(t)
  const file = join(notes, 'flow.md')
  const original = '---\n# original\n{owner: me, tags: [custom]} # keep\n---\n# Flow\n\nOne: two.\n'
  await writeFile(file, original)
  const { backup } = await migrateKnowledge({ root, write: true })
  assert.ok(backup)
  assert.equal(await readFile(join(backup, 'notes/flow.md'), 'utf8'), original)
  const migrated = await readFile(file, 'utf8')
  assert.ok(migrated.includes('owner: me, tags: [custom]} # keep'))
  assert.ok(migrated.endsWith('---\n# Flow\n\nOne: two.\n'))
  assert.deepEqual((await reindexKnowledge({ root })).map(e => [e.summary, e.tags]), [['One: two.', ['custom']]])
})

test('failed index update reports the saved note and recovery, failed rebuild preserves index', async t => {
  const { root, index, notes } = await fixture(t)
  await mkdir(index)
  await assert.rejects(addKnowledgeNote({ root, slug: 'saved', tags: ['safe'] }), /saved\.md.*note reindex/)
  await rm(index, { recursive: true })
  assert.deepEqual((await reindexKnowledge({ root }))[0].tags, ['safe'])
  const before = await readFile(index)
  await writeFile(join(notes, 'bad.md'), '---\ntags: [broken\n---\n# Bad')
  await assert.rejects(reindexKnowledge({ root }), /bad.md/)
  assert.deepEqual(await readFile(index), before)
  assert.deepEqual((await readdir(join(root, 'knowledge'))).sort(), ['INDEX.md', 'notes'])
})
