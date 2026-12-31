import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { parse } from 'yaml'

import { loadConfig } from '../lib/configLoader.ts'
import { sourceNames } from '../lib/skillRegistry.ts'
import { pathExists, repoRoot } from '../lib/utils.ts'

const exec = promisify(execFile)

test('clean offline install, re-link and cleanup use the complete shared catalog and an isolated HOME', async t => {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'fresh skill hosts ')))
  t.after(() => rm(base, { recursive: true, force: true }))
  const root = join(base, 'repo')
  const home = join(base, 'home')
  const upstream = join(base, 'upstream')
  const env = { HOME: home, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: 'file', GIT_TERMINAL_PROMPT: '0' }
  for (const dir of [root, home, upstream]) await mkdir(dir)
  for (const dir of [root, upstream]) await exec('git', ['init', '-q', '-b', 'main'], { cwd: dir, env })
  for (const path of ['agents', 'skills', 'rules', 'teams', 'scripts', 'docs', 'package.json']) {
    await cp(join(repoRoot(), path), join(root, path), { recursive: true, filter: path => path !== join(repoRoot(), 'scripts/tests') })
  }
  await symlink(join(repoRoot(), 'node_modules'), join(root, 'node_modules'), 'dir')
  await cp(join(repoRoot(), 'meta.template.ts'), join(root, 'shared.ts'))
  const shared = await loadConfig(repoRoot(), true)
  const skills = Object.values(shared.vendors).flatMap(vendor => Object.values(vendor.skills))
  for (const name of skills) {
    const dir = join(upstream, 'skills', name)
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'SKILL.md'), `---\nname: ${name}\ndescription: Offline fixture.\n---\n`)
  }
  await exec('git', ['add', '.'], { cwd: upstream, env })
  await exec('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'Fixture'], { cwd: upstream, env })
  const vendor = { source: upstream, skills: Object.fromEntries(skills.map(name => [name, name])) }
  await writeFile(join(root, 'meta.template.ts'), `export { createLinkTargets, localSkillSources, alwaysOnInstructionSkills } from './shared.ts'\nexport const vendors = { fixtures: ${JSON.stringify(vendor)} }\n`)
  const cli = async (...args: string[]) => {
    const result = await exec(process.execPath, ['scripts/skills.ts', ...args], { cwd: root, env }).catch(error => {
      throw new Error(`${error.stdout}\n${error.stderr}`, { cause: error })
    })
    return result.stdout
  }
  const destination = (path: string) => join(home, path.slice(2))
  for (const row of shared.linkTargets) {
    if (row.kind === 'skill' && row.dir === '~/.config/pi/skills') continue
    const path = 'file' in row ? dirname(row.file) : row.dir
    assert.ok(path.startsWith('~/'))
    await mkdir(destination(path), { recursive: true })
  }
  const roam = join(home, '.config/pi')
  const override = join(roam, 'AGENTS.override.md')
  const fallback = join(roam, 'AGENTS.md')
  assert.ok(await pathExists(roam))
  await writeFile(override, '') // Roam stops at the first readable file, even when empty.
  await writeFile(fallback, 'Personal fallback\n')
  await writeFile(join(home, '.pi/agent/AGENTS.override.md'), '')
  const external = join(base, 'external')
  await mkdir(external)
  const foreign = join(home, '.pi/agent/skills/foreign')
  await symlink(external, foreign, 'dir')
  await writeFile(join(external, 'SKILL.md'), 'External installation')
  assert.match(await cli('init'), /created: meta.ts/)
  assert.match(await cli('init'), /exists: vendor\/fixtures/)
  await assert.rejects(cli('update', '--vendor', 'missing'), /Unknown vendor/)
  await assert.rejects(cli('sync', '--vendor'), /Usage:/)
  await cli('sync')
  await cli('sync', '--vendor', 'fixtures')
  assert.equal(await pathExists(join(root, 'knowledge')), false)
  const instructions = join(home, '.codex/AGENTS.md')
  const body = (await readFile(join(root, 'rules/communication/RULES.md'), 'utf8')).trim()
  const old = `Personal instructions\n\n\n<!-- skills-managed:communication-rules:start -->\n${body}\n<!-- skills-managed:communication-rules:end -->\n`
  await writeFile(instructions, old)
  await cli('link')
  const cliRules = await readFile(join(home, '.pi/agent/AGENTS.md'), 'utf8')
  assert.match(cliRules, /skills-managed:agent-routing:start/)
  assert.equal(await readFile(override, 'utf8'), cliRules)
  assert.equal(await readFile(fallback, 'utf8'), 'Personal fallback\n')
  assert.equal(await readlink(join(roam, 'skills/dcr')), join(root, 'generated/dcr'))
  assert.equal(await pathExists(join(roam, 'agents')), false)
  assert.match(await cli('status'), /untracked: .*\.codex\/AGENTS.md#communication-rules/)
  const before = await readFile(instructions)
  const adopted = await cli('link', '--adopt-matching-sections')
  assert.equal(adopted.match(/^adopted:/gm)?.length, 1)
  assert.deepEqual(await readFile(instructions), before)
  assert.doesNotMatch(await cli('link', '--adopt-matching-sections'), /^adopted:/m)
  assert.match(await cli('validate'), /Validation passed/)
  assert.deepEqual(await readdir(join(root, 'local')), ['installations'])
  const personal = join(root, 'generated/personal-knowledge/SKILL.md')
  const guide = await readFile(personal, 'utf8')
  await cli('note', 'add', 'personal/tools/命令', '--summary', 'private-search-sentinel', '--alias', '查找命令')
  assert.match(await cli('note', 'search', '查找命令', '--scope', 'personal'), /private-search-sentinel/)
  assert.match(await cli('note', 'reindex'), /Indexed 1 note/)
  assert.equal(await readFile(personal, 'utf8'), guide)
  assert.doesNotMatch(guide, /private-search-sentinel|knowledge\/INDEX\.md/)
  const status = await cli('status')
  assert.match(status, /Host entries: [1-9]\d* verified/)
  assert.doesNotMatch(status, /untracked: .*AGENTS\.md/i)
  assert.match(status, /missing: .*external_directory/)
  await cli('link', '--permissions', 'add')
  assert.equal(await readFile(personal, 'utf8'), guide)
  assert.match(await cli('status'), /Host entries: [1-9]\d* verified; 0 require review/)
  assert.deepEqual((await readdir(join(root, 'generated'))).sort(), [...sourceNames(shared), 'agents'].sort())
  const roles = (await readdir(join(root, 'agents'), { withFileTypes: true })).filter(entry => entry.isDirectory())
  const animationRoles = ['motion-engineer', 'threejs-engineer', 'ui-designer']
  assert.ok(shared.agentOnlySkills.includes('animation-principles'))
  const hosts = new Set<string>()
  for (const row of shared.linkTargets) {
    if (row.kind === 'skill') {
      const files = await readdir(destination(row.dir))
      assert.deepEqual(files.filter(name => name !== 'foreign').sort(), [...row.include].sort())
      assert.ok(shared.agentOnlySkills.every(name => !files.includes(name)))
    }
    if (row.kind === 'agent') {
      hosts.add(row.format)
      for (const { name } of roles) {
        const body: string = await readFile(join(destination(row.dir), `${name}.md`), 'utf8')
        const header: Record<string, unknown> = parse(body.split('---')[1])
        assert.equal(header.name, name)
        assert.equal(header.skills, undefined)
        assert.match(body, /Respect explicit-request triggers/)
        assert.equal(body.includes('generated/animation-principles/SKILL.md'), animationRoles.includes(name), `${row.format}/${name}`)
        if (name === 'frontend-engineer') {
          assert.match(body, /rules\/frontend\/RULES.md/)
          assert.match(body, /generated\/vue-best-practices\/SKILL.md/)
          assert.match(body, /generated\/vercel-react-best-practices\/SKILL.md/)
          assert.doesNotMatch(body, /generated\/gsap-/)
        }
        if (name === 'motion-engineer') assert.match(body, /generated\/gsap-scrolltrigger\/SKILL.md/)
        if (name === 'backend-engineer') {
          assert.match(body, /generated\/supabase-postgres-best-practices\/SKILL.md/)
          assert.match(body, /explicitly request that CLI/)
          assert.doesNotMatch(body, /generated\/vue/)
        }
      }
    }
  }
  assert.deepEqual([...hosts].sort(), ['antigravity', 'claude', 'kimi-code', 'opencode', 'pi'])
  assert.match(await readFile(join(root, 'generated/agents/INDEX.md'), 'utf8'), /Skip copy-only edits/)
  await cli('cleanup', '--yes')
  const explicit = join(home, 'manual')
  await cli('link', '--target', explicit)
  const alias = join(home, 'pi-skills-alias')
  await symlink(join(home, '.pi/agent/skills'), alias, 'dir')
  await assert.rejects(cli('unlink', '--target', alias), /belongs to configured hosts/)
  assert.equal(await pathExists(join(alias, 'dcr')), true)
  await writeFile(join(root, 'meta.ts'), `export default { excludeSkills: ['communication-rules'] }\n`)
  await cli('link')
  assert.doesNotMatch(await readFile(join(home, '.codex/AGENTS.md'), 'utf8'), /skills-managed:communication-rules/)
  await cli('unlink')
  assert.equal(await pathExists(join(explicit, 'dcr')), true)
  await cli('unlink', '--target', explicit)
  assert.equal(await pathExists(join(explicit, 'dcr')), false)
  assert.equal(await readlink(foreign), external)
  assert.equal(await readFile(join(foreign, 'SKILL.md'), 'utf8'), 'External installation')
  assert.equal(await pathExists(join(home, '.pi/agent/skills/dcr')), false)
  assert.equal(await pathExists(join(roam, 'skills/dcr')), false)
  assert.equal(await readFile(override, 'utf8'), '')
  assert.equal(await readFile(fallback, 'utf8'), 'Personal fallback\n')
})
