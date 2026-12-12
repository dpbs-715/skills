import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'

import { migrateConfig } from '../commands/migrate.ts'
import { initConfig, loadConfig, localFile } from '../lib/configLoader.ts'
import { pathExists } from '../lib/utils.ts'

const source = (name: string) => ({ kind: 'directory' as const, name, path: `skills/${name}` })
const shared = `
export const localSkillSources = ${JSON.stringify(['old', 'hidden', 'new', 'private'].map(source))}
export const vendors = { lib: { source: 'fixture', skills: { one: 'one', two: 'two' } } }
export const alwaysOnInstructionSkills = []
export function createLinkTargets(include) {
  return [{ kind: 'skill', dir: '~/default', include }, { kind: 'agent', dir: '~/profiles', format: 'pi' }]
}
`
const old = `
export const Skill = { Old: 'old', Hidden: 'hidden', Special: 'private' }
export const localSkillSources = ${JSON.stringify(['old', 'hidden', 'private'].map(source))}
export const vendors = { lib: { source: 'fixture', skills: { one: 'one' } } }
export const alwaysOnInstructionSkills = []
export const agentOnlySkills = ['private']
export const installableSkills = ['old', 'one']
export const linkTargets = [
  { kind: 'skill', dir: '~/default', include: ['old'] },
  { kind: 'skill', dir: '~/custom', include: ['one'] },
  { kind: 'json-array', file: '~/grants', property: 'paths', include: ['only-me'] },
]
`

async function role(root: string, name: string, agentOnlySkills: string[], skills: string[] = []) {
  const dir = join(root, 'agents', name)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'agent.json'), JSON.stringify({ name, description: 'Fixture.', skills, agentOnlySkills, rules: [] }))
  await writeFile(join(dir, 'AGENT.md'), '# Fixture\n')
}

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'meta-fixture-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'package.json'), '{"type":"module"}')
  await writeFile(join(root, 'meta.template.ts'), shared)
  await role(root, 'first', ['private'])
  return { root, file: join(root, 'meta.ts') }
}

test('minimal overrides inherit new sources and roles; explicit exclusions and custom targets survive', async t => {
  const { root, file } = await fixture(t)
  await initConfig(root)
  assert.deepEqual((await loadConfig(root)).agentOnlySkills, ['private'])
  await writeFile(file, localFile({
    excludeSkills: ['hidden'], excludeTargets: ['~/profiles'],
    localSkillSources: [{ ...source('old'), path: 'mine' }, source('added')],
    addTargets: [{ from: '~/default', dir: '~/custom', exclude: ['old'] }],
  }))
  await role(root, 'second', ['private', 'two'])
  const config = await loadConfig(root)
  assert.deepEqual(config.agentOnlySkills, ['private', 'two'])
  assert.deepEqual(config.installableSkills, ['old', 'new', 'added', 'one'])
  assert.equal(config.localSkillSources.length, 5)
  assert.deepEqual(config.localSkillSources[0], { ...source('old'), path: 'mine' })
  assert.deepEqual(config.linkTargets, [
    { kind: 'skill', dir: '~/default', include: ['old', 'new', 'added', 'one'] },
    { kind: 'skill', dir: '~/custom', include: ['new', 'added', 'one'] },
  ])
  await writeFile(file, localFile({ vendors: { lib: null }, linkTargets: [] }))
  await assert.rejects(loadConfig(root), /Unknown agent-only skill two/)
  await role(root, 'second', ['private'])
  assert.deepEqual((await loadConfig(root)).linkTargets, [])
})

test('legacy upgrade preserves selected clients, per-target exclusions, custom permissions and backup contents', async t => {
  const { root, file } = await fixture(t)
  await writeFile(file, old)
  const config = await loadConfig(root)
  assert.deepEqual(config.installableSkills, ['old', 'new', 'one', 'two'])
  assert.deepEqual(config.linkTargets, [
    { kind: 'skill', dir: '~/default', include: ['old', 'new', 'two'] },
    { kind: 'skill', dir: '~/custom', include: ['one'] },
    { kind: 'json-array', file: '~/grants', property: 'paths', include: ['only-me'] },
  ])
  const preview = await migrateConfig({ root })
  assert.match(preview.message, /Inherited additions: new, two/)
  assert.equal(await pathExists(join(root, 'local')), false)
  assert.equal(await readFile(file, 'utf8'), old)
  const { backup } = await migrateConfig({ root, write: true })
  assert.ok(backup)
  assert.equal(await readFile(backup, 'utf8'), old)
  assert.deepEqual(await loadConfig(root), config)
  assert.match((await migrateConfig({ root, write: true })).message, /Already/)
  await writeFile(file, await readFile(backup))
  assert.deepEqual(await loadConfig(root), config)
})

test('a previous template distinguishes an entirely removed skill from a later addition', async t => {
  const { root, file } = await fixture(t)
  await writeFile(file, old.replace("Hidden: 'hidden',", '').replace(`${JSON.stringify(source('hidden'))},`, ''))
  await writeFile(join(root, 'old.ts'), old)
  const preview = await migrateConfig({ root, base: 'old.ts' })
  assert.match(preview.message, /excludeSources/)
  await migrateConfig({ root, base: 'old.ts', write: true })
  const config = await loadConfig(root)
  assert.ok(!config.installableSkills.includes('hidden'))
  assert.ok(config.installableSkills.includes('new'))
})

test('a failed backup or a malformed file never replaces local config; retry and restore are possible', async t => {
  const { root, file } = await fixture(t)
  await writeFile(file, old)
  await writeFile(join(root, 'local'), 'occupied')
  await assert.rejects(migrateConfig({ root, write: true }), /EEXIST/)
  assert.equal(await readFile(file, 'utf8'), old)
  await rm(join(root, 'local'))
  await symlink(root, join(root, 'local'), 'dir')
  await assert.rejects(migrateConfig({ root, write: true }), /symlinked/)
  await rm(join(root, 'local'))
  const { backup } = await migrateConfig({ root, write: true })
  assert.ok(backup)
  await writeFile(file, 'throw new Error("bad override")')
  await assert.rejects(migrateConfig({ root, write: true }), /bad override/)
  assert.equal(await readFile(file, 'utf8'), 'throw new Error("bad override")')
  await writeFile(file, await readFile(backup))
  assert.equal(await readFile(file, 'utf8'), old)
})

test('rejects duplicate or unknown declarations, mixed scopes and explicit global role-only targets', async t => {
  const { root, file } = await fixture(t)
  await role(root, 'second', ['private', 'private'])
  await assert.rejects(loadConfig(root), /duplicate agentOnlySkills entry private/)
  await role(root, 'second', [], ['private'])
  await assert.rejects(loadConfig(root), /both shared.*role-only/)
  await role(root, 'second', [], ['missing'])
  await assert.rejects(loadConfig(root), /Unknown skill missing/)
  await role(root, 'second', [], ['old', 'old'])
  await assert.rejects(loadConfig(root), /duplicate skills/)
  await role(root, 'second', ['private'])
  await writeFile(file, localFile({ localSkillSources: [source('one')] }))
  await assert.rejects(loadConfig(root), /Duplicate output skill: one/)
  await writeFile(file, localFile({ linkTargets: [{ kind: 'skill', dir: '~/custom', include: ['private'] }] }))
  await assert.rejects(loadConfig(root), /role-only skill private/)
})
