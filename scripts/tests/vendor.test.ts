import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { syncVendorSkills, type VendorSkillMeta } from '../lib/vendor.ts'

const temporaryPaths: string[] = []

async function createTempDir(prefix: string): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), prefix))
  temporaryPaths.push(path)
  return path
}

async function createVendorSkill(root: string, vendor: string, skill: string): Promise<void> {
  const skillDir = join(root, 'vendor', vendor, 'skills', skill)
  await mkdir(skillDir, { recursive: true })
  await writeFile(join(skillDir, 'SKILL.md'), `---\nname: ${skill}\ndescription: Use when testing.\n---\n`)
  await writeFile(join(skillDir, 'notes.md'), `# ${skill}\n`)
}

test('syncs configured vendor skills into the generated directory', async () => {
  const root = await createTempDir('skills-repo-')
  await createVendorSkill(root, 'gsap', 'gsap-core')
  await writeFile(join(root, 'vendor', 'gsap', 'LICENSE'), 'MIT\n')
  await writeFile(join(root, 'vendor', 'gsap', 'NOTICE.md'), 'Upstream attribution\n')

  const vendors: Record<string, VendorSkillMeta> = {
    gsap: {
      source: 'https://github.com/greensock/gsap-skills',
      skills: {
        'gsap-core': 'gsap-core',
      },
    },
  }

  const results = await syncVendorSkills({
    root,
    vendors,
    date: '2026-06-05',
    resolveGitSha: async () => 'abc123',
  })

  assert.deepEqual(results, [{
    vendor: 'gsap',
    sourceSkill: 'gsap-core',
    outputSkill: 'gsap-core',
    status: 'synced',
  }])
  assert.match(await readFile(join(root, 'generated', 'gsap-core', 'SKILL.md'), 'utf-8'), /name: gsap-core/)
  assert.equal(await readFile(join(root, 'generated', 'gsap-core', 'notes.md'), 'utf-8'), '# gsap-core\n')
  assert.equal(await readFile(join(root, 'generated', 'gsap-core', 'LICENSE.md'), 'utf-8'), 'MIT\n')
  assert.equal(await readFile(join(root, 'generated', 'gsap-core', 'NOTICE.md'), 'utf-8'), 'Upstream attribution\n')
  assert.equal(await readFile(join(root, 'generated', 'gsap-core', 'SYNC.md'), 'utf-8'), `# Sync Info

- **Source:** \`vendor/gsap/skills/gsap-core\`
- **Repository:** https://github.com/greensock/gsap-skills
- **Git SHA:** \`abc123\`
- **Synced:** 2026-06-05
`)
})

test('syncs skills from a configured source directory and records their origin', async () => {
  const root = await createTempDir('skills-repo-')
  const skillsDir = '.well-known/agent-skills'
  const source = join(root, 'vendor', 'apifox', skillsDir, 'apifox-cli')
  await mkdir(source, { recursive: true })
  await writeFile(join(source, 'SKILL.md'), '---\nname: apifox-cli\ndescription: Manage APIs.\n---\n')

  const results = await syncVendorSkills({
    root,
    vendors: {
      apifox: {
        source: 'https://github.com/apifox/apifox-cli-skills.git',
        skillsDir,
        skills: { 'apifox-cli': 'apifox-cli' },
      },
    },
    resolveGitSha: async () => 'abc123',
  })

  assert.equal(results[0]?.status, 'synced')
  assert.equal(
    await readFile(join(root, 'generated', 'apifox-cli', 'SKILL.md'), 'utf-8'),
    await readFile(join(source, 'SKILL.md'), 'utf-8'),
  )
  assert.match(
    await readFile(join(root, 'generated', 'apifox-cli', 'SYNC.md'), 'utf-8'),
    /vendor\/apifox\/\.well-known\/agent-skills\/apifox-cli/,
  )
})

test('syncs a root skill and a nested skill from the same vendor without bundling the checkout', async () => {
  const root = await createTempDir('skills-repo-')
  const vendorPath = join(root, 'vendor', 'art')
  await createVendorSkill(root, 'art', 'poster')
  await mkdir(join(vendorPath, 'scripts'))
  await writeFile(join(vendorPath, 'SKILL.md'), '---\nname: stickers\ndescription: Make stickers.\n---\n')
  await writeFile(join(vendorPath, 'scripts', 'export.py'), 'print("export")\n')
  await writeFile(join(vendorPath, '.git'), 'checkout metadata\n')

  const vendor: VendorSkillMeta = {
    source: 'https://example.com/art.git',
    skillsDir: '.',
    skills: { '.': 'stickers', 'skills/poster': 'poster' },
    rootSkillFiles: ['SKILL.md', 'scripts'],
  }
  const options = { root, vendors: { art: vendor }, resolveGitSha: async () => 'abc123' }
  const results = await syncVendorSkills(options)
  assert.deepEqual(results.map(result => result.status), ['synced', 'synced'])
  const stickers = join(root, 'generated', 'stickers')
  assert.deepEqual((await readdir(stickers)).sort(), ['SKILL.md', 'SYNC.md', 'scripts'])
  assert.equal(await readFile(join(stickers, 'scripts', 'export.py'), 'utf8'), 'print("export")\n')
  assert.match(await readFile(join(stickers, 'SYNC.md'), 'utf8'), /Source:\*\* `vendor\/art`/)
  assert.equal(await readFile(join(root, 'generated', 'poster', 'notes.md'), 'utf8'), '# poster\n')

  // An upstream layout change must leave the last usable bundle in place.
  await rm(join(vendorPath, 'scripts'), { recursive: true })
  assert.equal((await syncVendorSkills(options))[0].status, 'missing-skill')
  assert.equal(await readFile(join(stickers, 'scripts', 'export.py'), 'utf8'), 'print("export")\n')
  delete vendor.rootSkillFiles
  await assert.rejects(syncVendorSkills(options), /rootSkillFiles/)
})

test('reports missing vendor directories without creating output skills', async () => {
  const root = await createTempDir('skills-repo-')
  const vendors: Record<string, VendorSkillMeta> = {
    gsap: {
      source: 'https://github.com/greensock/gsap-skills',
      skills: {
        'gsap-core': 'gsap-core',
      },
    },
  }

  const results = await syncVendorSkills({ root, vendors })

  assert.deepEqual(results, [{
    vendor: 'gsap',
    sourceSkill: 'gsap-core',
    outputSkill: 'gsap-core',
    status: 'missing-vendor',
  }])
  await assert.rejects(() => readFile(join(root, 'generated', 'gsap-core', 'SKILL.md')), /ENOENT/)
})

test('reports configured skills that are missing from an existing vendor', async () => {
  const root = await createTempDir('skills-repo-')
  await mkdir(join(root, 'vendor', 'gsap', 'skills'), { recursive: true })
  const vendors: Record<string, VendorSkillMeta> = {
    gsap: {
      source: 'https://github.com/greensock/gsap-skills',
      skills: {
        'gsap-core': 'gsap-core',
      },
    },
  }

  const results = await syncVendorSkills({ root, vendors })

  assert.deepEqual(results, [{
    vendor: 'gsap',
    sourceSkill: 'gsap-core',
    outputSkill: 'gsap-core',
    status: 'missing-skill',
  }])
})

test('rejects duplicate output skill mappings before copying', async () => {
  const root = await createTempDir('skills-repo-')
  await createVendorSkill(root, 'gsap', 'gsap-core')
  await createVendorSkill(root, 'gsap', 'gsap-react')
  const vendors: Record<string, VendorSkillMeta> = {
    gsap: {
      source: 'https://github.com/greensock/gsap-skills',
      skills: {
        'gsap-core': 'gsap',
        'gsap-react': 'gsap',
      },
    },
  }

  await assert.rejects(
    () => syncVendorSkills({ root, vendors }),
    /Duplicate output skill mapping: gsap/,
  )
  await assert.rejects(() => readFile(join(root, 'generated', 'gsap', 'SKILL.md')), /ENOENT/)
})

test.after(async () => {
  await Promise.all(temporaryPaths.map(path => rm(path, { recursive: true, force: true })))
})
