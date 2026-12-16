import assert from 'node:assert/strict'
import { link, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { linkAll, runLink, unlinkAll } from '../commands/link.ts'
import { ensureMarkdownSection } from '../lib/markdownInstructions.ts'
import { writeAtomic } from '../lib/atomicFiles.ts'
import { inspectInstalled, installationStatus } from '../lib/installation.ts'
import { withInstallation, type InstalledJson } from '../lib/installRecords.ts'
import type { LinkTarget } from '../lib/metaTypes.ts'
import { pathExists } from '../lib/utils.ts'

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'installation-state-')))
  t.after(() => rm(root, { force: true, recursive: true }))
  const host = join(root, 'host')
  await mkdir(join(host, 'skills'), { recursive: true })
  const file = join(host, 'opencode.json')
  const markdown = join(host, 'AGENTS.md')
  const original = { permission: { external_directory: { '*': 'deny' } }, instructions: ['existing'], secret: 'do-not-copy' }
  await writeFile(file, JSON.stringify(original))
  await writeFile(markdown, 'personal\n')
  await writeFile(join(root, 'policy.md'), 'Hello tester')
  const targets: LinkTarget[] = [
    { kind: 'markdown-section', section: 'policy', source: 'policy.md', file: markdown, preferExisting: ['override.md'] },
    { kind: 'json-array', file, property: 'instructions', include: ['existing', 'ours'] },
    { kind: 'json-object', file, path: ['permission', 'external_directory'], entries: [{ key: '*', value: 'ask' }, { key: 'ours', value: 'allow' }] },
    { kind: 'skill', dir: join(host, 'skills'), include: ['policy'] },
  ]
  const options = { root, targets, permissions: 'replace' as const, localSkillSources: [
    { name: 'policy', kind: 'document' as const, title: 'Policy', description: 'Test policy.', instructions: [], source: 'policy.md' },
  ] }
  const directory = join(root, 'local/installations')
  const receipt = async () => {
    const [name] = (await readdir(directory)).filter(file => file.endsWith('.json'))
    return readFile(join(directory, name), 'utf8')
  }
  const json = async () => JSON.parse(await readFile(file, 'utf8'))
  return { root, options, host, markdown, file, original, receipt, json }
}

test('status includes explicit destinations and flags dangling links without changing them', async t => {
  const { root, host } = await fixture(t)
  const dir = join(host, 'skills')
  const file = join(dir, 'manual')
  const item = { kind: 'link' as const, file, source: join(root, 'generated/manual') }
  await withInstallation(root, dir, inspectInstalled, state => state.apply([item], () => symlink(item.source, file)))
  assert.ok((await installationStatus(root, [])).some(row => row.status === 'dangling' && row.name.includes('manual')))
  await unlinkAll({ root, targets: [{ kind: 'skill', dir, include: [] }] })
  assert.equal(await pathExists(file), true)
})

test('status does not count an alternate spelling of one instruction file as historical content', async t => {
  const { root, options, host, markdown } = await fixture(t)
  const row = options.targets[0]
  assert.ok(row.kind === 'markdown-section')
  row.preferExisting = ['AGENTS.md', 'AGENTS.MD']
  await linkAll(options)
  const alias = join(host, 'AGENTS.MD')
  if (!await pathExists(alias)) await link(markdown, alias)
  const status = await installationStatus(root, options.targets)
  assert.equal(status.filter(row => row.name.endsWith('#policy')).length, 1)
  assert.ok(status.every(row => row.status !== 'untracked' || row.name.endsWith('#instructions')))
})

test('status surfaces unrecorded retired blocks in selected and alternate instruction files without adopting them', async t => {
  const { root, options, host, markdown } = await fixture(t)
  const block = '<!-- skills-managed:old:start -->\nLegacy\n<!-- skills-managed:old:end -->\n'
  const alternate = join(host, 'override.md')
  await writeFile(markdown, block)
  await writeFile(alternate, block)
  const rows = await installationStatus(root, options.targets)
  assert.equal(rows.filter(row => row.status === 'untracked' && row.name.endsWith('#old')).length, 2)
  await unlinkAll(options)
  assert.equal(await readFile(markdown, 'utf8'), block)
  assert.equal(await readFile(alternate, 'utf8'), block)
})

test('unreadable host file does not prevent status checks for the rest of the installation', async t => {
  const { root, options, file } = await fixture(t)
  await linkAll(options)
  await writeFile(file, '{')
  const status = await installationStatus(root, options.targets)
  assert.ok(status.some(row => row.status === 'unreadable'))
  assert.ok(status.some(row => row.status === 'installed'))
  assert.equal(await readFile(file, 'utf8'), '{')
})

test('receipts store only changed settings and link identity; status detects drift without writing', async t => {
  const { root, options, host, file, json, receipt } = await fixture(t)
  await linkAll(options)
  const before = await receipt()
  assert.doesNotMatch(before, /do-not-copy|Hello tester|personal/)
  assert.match(before, /deny/)
  assert.match(before, /generated/)
  const settings = await json()
  settings.permission.external_directory['*'] = 'allow'
  await writeFile(file, JSON.stringify(settings))
  await rm(join(host, 'skills/policy'))
  const status = await installationStatus(root, options.targets.slice(1))
  assert.ok(status.some(row => row.status === 'modified'))
  assert.ok(status.some(row => row.status === 'missing'))
  assert.ok(status.some(row => row.status === 'retired'))
  assert.equal(await receipt(), before)
})

test('publication refuses stale reads, concurrent creations and redirected files without leaving temporary output', async t => {
  const { host, file, markdown, json, original } = await fixture(t)
  const before = await readdir(host)
  await assert.rejects(writeAtomic(file, '{}', 'stale'), /File changed/)
  await assert.rejects(writeAtomic(file, '{}', null), /EEXIST/)
  assert.deepEqual(await json(), original)
  await rm(file)
  await symlink(markdown, file)
  await assert.rejects(writeAtomic(file, '{}', 'personal\n'), /non-file/)
  assert.equal(await readFile(markdown, 'utf8'), 'personal\n')
  assert.deepEqual((await readdir(host)).sort(), before.sort())
})

test('completed changes remain discoverable if the next host fails', async t => {
  const { root, options, markdown, receipt } = await fixture(t)
  const broken = join(root, 'broken.json')
  await writeFile(broken, 'not JSON')
  options.targets.push({ kind: 'json-array', file: broken, property: 'instructions', include: ['extra'] })
  await assert.rejects(linkAll(options))
  assert.match(await receipt(), /AGENTS.md/)
  assert.match(await readFile(markdown, 'utf8'), /Hello tester/)
})

test('switching to an alias of the same host never retires the active entries', async t => {
  const { root, host, options, markdown, file, json, original } = await fixture(t)
  const alias = join(root, 'alias')
  await symlink(host, alias, 'dir')
  await linkAll(options)
  const targets = options.targets.map(target => 'dir' in target
    ? { ...target, dir: target.dir.replace(host, alias) } : { ...target, file: target.file.replace(host, alias) })
  const result = await linkAll({ ...options, targets })
  assert.ok(result.every(row => row.status === 'exists'))
  assert.equal(await pathExists(join(host, 'skills/policy')), true)
  assert.match(await readFile(markdown, 'utf8'), /Hello tester/)
  assert.equal((await json()).permission.external_directory['*'], 'ask')
  assert.deepEqual(await readFile(file), await readFile(join(alias, 'opencode.json')))
  await unlinkAll({ root, targets: [] })
  assert.deepEqual(await json(), original)
})

test('explicit adoption records only exact existing sections without rewriting files or claiming JSON', async t => {
  const { root, host, options, markdown, file, original, json } = await fixture(t)
  const row = options.targets[0]
  assert.ok(row.kind === 'markdown-section')
  const other = { ...row, file: join(host, 'other.md'), preferExisting: [] }
  await ensureMarkdownSection(row, root)
  await ensureMarkdownSection(other, root)
  await writeFile(other.file, 'user ' + (await readFile(other.file, 'utf8')).replace('Hello tester', 'Edited'))
  const before = await readFile(markdown)
  const untouched = await readFile(other.file)
  const settings = { ...original, instructions: ['existing', 'ours'] }
  await writeFile(file, JSON.stringify(settings))
  const selection = { root, localSkillSources: [], targets: [row, other, options.targets[1]] }
  await linkAll(selection)
  assert.ok((await installationStatus(root, selection.targets)).some(r => r.status === 'untracked' && r.name.endsWith('AGENTS.md#policy')))
  const result = await linkAll({ ...selection, adoptMatchingSections: true })
  assert.equal(result.filter(row => row.status === 'adopted').length, 1)
  assert.equal(result.filter(row => row.status === 'conflict').length, 1)
  assert.deepEqual(await readFile(markdown), before)
  await writeFile(join(root, 'policy.md'), 'Updated text')
  await linkAll(selection)
  assert.match(await readFile(markdown, 'utf8'), /Updated text/)
  await unlinkAll({ root, targets: [] })
  assert.equal(await readFile(markdown, 'utf8'), 'personal\n')
  assert.deepEqual(await readFile(other.file), untouched)
  assert.deepEqual(await json(), settings)
  await assert.rejects(runLink(['--target', host, '--adopt-matching-sections']), /Cannot combine/)
})

test('changing a configured array or object key retains original container ownership', async t => {
  const { root, file, original, json } = await fixture(t)
  const install = (name: string) => linkAll({ root, localSkillSources: [], targets: [
    { kind: 'json-array', file, property: ['settings', 'instructions'], include: [name] },
    { kind: 'json-object', file, path: ['other', 'config'], entries: [{ key: name, value: 'yes' }] },
  ] })
  await install('first')
  await install('next')
  await unlinkAll({ root, targets: [] })
  assert.deepEqual(await json(), original)
})

test('changing a configured JSON path does not claim a user-created empty sibling array', async t => {
  const { root, file, json, original } = await fixture(t)
  const install = (name: string) => linkAll({ root, localSkillSources: [], targets: [
    { kind: 'json-array', file, property: ['settings', name], include: ['ours'] },
  ] })
  await install('old')
  const settings = await json()
  settings.settings.personal = []
  await writeFile(file, JSON.stringify(settings))
  await install('personal')
  await unlinkAll({ root, targets: [] })
  assert.deepEqual(await json(), { ...original, settings: { personal: [] } })
})

test('a later user write matching a failed attempt is not adopted during recovery', async t => {
  const { root, file, json } = await fixture(t)
  const item: InstalledJson = { kind: 'json-object', file, path: ['permission', 'external_directory', '*'], previous: 'deny', value: 'ask' }
  await assert.rejects(withInstallation(root, 'configured', inspectInstalled, state => state.apply([item], beforePublish =>
    writeAtomic(file, '{}', 'concurrent edit', beforePublish))), /File changed/)
  assert.ok((await installationStatus(root, [])).some(row => row.status === 'pending'))
  const user = await json()
  user.permission.external_directory['*'] = 'ask'
  await writeFile(file, JSON.stringify(user))
  await unlinkAll({ root, targets: [] })
  assert.deepEqual(await json(), user)
})

test('recovery checks pending writes against live values before reverting, without replay', async t => {
  const { root, file, json, original } = await fixture(t)
  const item: InstalledJson = { kind: 'json-object', file, path: ['permission', 'external_directory', '*'], previous: 'deny', value: 'ask' }
  for (const dispatched of [false, true]) {
    const settings = await json()
    settings.permission.external_directory['*'] = 'ask'
    const before = await readFile(file, 'utf8')
    await assert.rejects(withInstallation(root, 'configured', inspectInstalled, state => state.apply([item], async beforePublish => {
      await writeAtomic(file, JSON.stringify(settings), before, async temp => {
        await beforePublish(temp)
        if (!dispatched) throw new Error('interrupted')
      })
      throw new Error('interrupted')
    })), /interrupted/)
    assert.ok((await installationStatus(root, [])).some(row => row.status === 'pending'))
    const results = await unlinkAll({ root, targets: [] })
    assert.equal(results.length, dispatched ? 1 : 0)
    assert.deepEqual(await json(), original)
    assert.deepEqual(await installationStatus(root, []), [])
  }
})

test('legacy settings are reported but not claimed, and a different checkout cannot delete another block', async t => {
  const { root, options, file, json, original, markdown } = await fixture(t)
  const settings = { ...original, instructions: ['existing', 'ours'] }
  await writeFile(file, JSON.stringify(settings))
  await linkAll(options)
  const other = await fixture(t)
  await linkAll({ ...other.options, targets: [options.targets[0]] })
  await unlinkAll({ root: other.root, targets: [options.targets[0]] })
  assert.match(await readFile(markdown, 'utf8'), /Hello tester/)
  await unlinkAll({ root, targets: [] })
  assert.deepEqual(await json(), settings)
})

test('removed targets are undone on relink and unlink, including a changed preferred file', async t => {
  const { root, options, host, markdown, json, original } = await fixture(t)
  await linkAll(options)
  await linkAll(options)
  const alternate = join(host, 'override.md')
  await writeFile(alternate, 'user override')
  await linkAll({ ...options, targets: options.targets.slice(0, 1) })
  assert.equal(await readFile(markdown, 'utf8'), 'personal\n')
  assert.match(await readFile(alternate, 'utf8'), /Hello tester/)
  assert.deepEqual(await json(), original)
  assert.equal(await pathExists(join(host, 'skills/policy')), false)
  await unlinkAll({ root, targets: [] })
  assert.equal(await readFile(alternate, 'utf8'), 'user override')
  assert.deepEqual(await unlinkAll({ root, targets: [] }), [])
})

test('user edits, pre-existing settings and foreign symlinks survive relink and unlink', async t => {
  const { root, options, file, host, markdown, json } = await fixture(t)
  await linkAll(options)
  const settings = await json()
  settings.permission.external_directory['*'] = 'allow'
  settings.instructions.push('added-by-user')
  await writeFile(file, JSON.stringify(settings))
  const changed = (await readFile(markdown, 'utf8')).replace('Hello tester', 'Edited by user')
  await writeFile(markdown, changed)
  const link = join(host, 'skills/policy')
  await rm(link)
  await symlink(file, link)
  const relink = await linkAll(options)
  assert.ok(relink.some(row => row.status === 'conflict'))
  const removed = await unlinkAll({ root, targets: [] })
  assert.ok(removed.some(row => row.status === 'conflict'))
  assert.equal(await readFile(markdown, 'utf8'), changed)
  assert.equal(await pathExists(link), true)
  assert.deepEqual((await json()).permission.external_directory, { '*': 'allow' })
  assert.deepEqual((await json()).instructions, ['existing', 'added-by-user'])
})
