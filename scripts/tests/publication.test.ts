import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { linkAll } from '../commands/link.ts'
import { publishDirectories } from '../lib/publication.ts'
import type { LocalSkillSource } from '../lib/metaTypes.ts'

async function installation(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'publish-local-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  const generated = join(root, 'generated')
  const sources: LocalSkillSource[] = ['alpha', 'bravo'].map(name => ({
    kind: 'document', name, source: `${name}.md`, instructions: [], title: name, description: 'Test rule.',
  }))
  const role = join(root, 'agents/tester')
  await mkdir(role, { recursive: true })
  await writeFile(join(role, 'agent.json'), JSON.stringify({ name: 'tester', description: 'Test', rules: [], skills: [] }))
  await writeFile(join(role, 'AGENT.md'), '# Good role')
  for (const name of ['alpha', 'bravo']) await writeFile(join(root, `${name}.md`), 'Old content')
  const link = () => linkAll({ root, localSkillSources: sources, targets: [{ kind: 'rule', dir: join(root, 'host'), include: ['alpha', 'bravo'] }] })
  await link()
  await writeFile(join(root, 'alpha.md'), 'New content')
  const check = async () => {
    for (const name of ['alpha', 'bravo']) assert.match(await readFile(join(root, `host/${name}.md`), 'utf8'), /Old content/)
    assert.match(await readFile(join(generated, 'agents/pi/tester.md'), 'utf8'), /Good role/)
    assert.deepEqual((await readdir(generated)).sort(), ['agents', 'alpha', 'bravo'])
  }
  return { root, generated, role, sources, link, check }
}

test('document read and late role failures leave the complete installed batch readable', async t => {
  const { root, role, link, check } = await installation(t)
  const second = join(root, 'bravo.md')
  await rm(second)
  await mkdir(second)
  await assert.rejects(link(), /EISDIR/)
  await check()
  await rm(second, { recursive: true })
  await writeFile(second, 'New')
  await writeFile(join(role, 'AGENT.md'), '')
  await assert.rejects(link(), /Empty agent/)
  await check()
})

test('invalid directory package or copy error never replaces a good render', async t => {
  const { root, sources, link, check } = await installation(t)
  sources[1] = { kind: 'directory', name: 'bravo', path: 'package' }
  await mkdir(join(root, 'package'))
  await writeFile(join(root, 'package/SKILL.md'), 'bad')
  await assert.rejects(link(), /frontmatter/)
  await check()
  await rm(join(root, 'package/SKILL.md'))
  await mkdir(join(root, 'package/SKILL.md'))
  await assert.rejects(link())
  await check()
})

test('a linked source directory cannot redirect template expansion into original files', async t => {
  const { root, sources, link, check } = await installation(t)
  const original = '---\nname: bravo\ndescription: Test.\n---\n{{REPO_ROOT}}/rules/\n'
  await mkdir(join(root, 'outside'))
  await writeFile(join(root, 'outside/SKILL.md'), original)
  await symlink(join(root, 'outside'), join(root, 'package'), 'dir')
  sources[1] = { kind: 'directory', name: 'bravo', path: 'package' }
  await assert.rejects(link(), /symlink/)
  assert.equal(await readFile(join(root, 'outside/SKILL.md'), 'utf8'), original)
  await check()
})

test('a directory copy failure after another package is built keeps the old batch', async t => {
  const { root, sources, link, check } = await installation(t)
  sources[1] = { kind: 'directory', name: 'bravo', path: 'package' }
  await mkdir(join(root, 'package'))
  await writeFile(join(root, 'package/SKILL.md'), '---\nname: bravo\ndescription: copy test\n---\n')
  if (process.platform === 'win32') return t.skip('requires a Unix socket in the package')
  const server = createServer()
  server.listen(join(root, 'package/socket'))
  try {
    await once(server, 'listening')
    await assert.rejects(link(), /socket|ERR_FS_CP/u)
    await check()
  }
  finally { server.close() }
})

test('a failed restore retains the recovery directory and still restores other packages', async t => {
  const { generated } = await installation(t)
  let stage = ''
  await assert.rejects(publishDirectories(generated, ['alpha', 'bravo'], async directory => {
    stage = directory
    for (const name of ['alpha', 'bravo']) await mkdir(join(stage, name))
  }, async () => {
    await rename(join(stage, '.previous-bravo'), join(stage, 'saved-bravo'))
    throw new Error('forced failure')
  }), (error: Error) => error.message.includes(`Inspect backups in ${stage}`))
  assert.match(await readFile(join(generated, 'alpha/SKILL.md'), 'utf8'), /Old content/)
  assert.match(await readFile(join(stage, 'saved-bravo/SKILL.md'), 'utf8'), /Old content/)
})

test('late replacement failure reverses earlier replacements and preserves foreign entries', async t => {
  const { root, generated, sources, link, check } = await installation(t)
  await symlink(join(root, 'alpha.md'), join(generated, 'third'))
  sources.push({ ...sources[0], name: 'third' })
  await assert.rejects(link(), /non-directory/)
  assert.equal(await readFile(join(generated, 'third'), 'utf8'), 'New content')
  await rm(join(generated, 'third'))
  await check()
})
