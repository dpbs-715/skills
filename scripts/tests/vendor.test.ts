import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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
  assert.equal(await readFile(join(root, 'generated', 'gsap-core', 'SYNC.md'), 'utf-8'), `# Sync Info

- **Source:** \`vendor/gsap/skills/gsap-core\`
- **Repository:** https://github.com/greensock/gsap-skills
- **Git SHA:** \`abc123\`
- **Synced:** 2026-06-05
`)
})

test('syncs skills from a configured source directory with attribution and provenance', async () => {
  const root = await createTempDir('skills-repo-')
  const vendorPath = join(root, 'vendor', 'impeccable')
  const skillsDir = '.agents/skills'
  const source = join(vendorPath, skillsDir, 'impeccable')
  const output = join(root, 'generated', 'impeccable')
  await mkdir(source, { recursive: true })
  await writeFile(join(source, 'SKILL.md'), '---\nname: impeccable\ndescription: Review design.\n---\n')
  await writeFile(join(vendorPath, 'LICENSE'), 'Apache-2.0\n')
  await writeFile(join(vendorPath, 'NOTICE.md'), '# Third-Party Notices\n')

  const results = await syncVendorSkills({
    root,
    vendors: {
      impeccable: {
        source: 'https://github.com/pbakaus/impeccable.git',
        skillsDir,
        skills: { impeccable: 'impeccable' },
      },
    },
    resolveGitSha: async () => 'abc123',
  })

  assert.equal(results[0]?.status, 'synced')
  assert.equal(await readFile(join(output, 'SKILL.md'), 'utf-8'), await readFile(join(source, 'SKILL.md'), 'utf-8'))
  assert.equal(await readFile(join(output, 'LICENSE.md'), 'utf-8'), 'Apache-2.0\n')
  assert.equal(await readFile(join(output, 'NOTICE.md'), 'utf-8'), '# Third-Party Notices\n')
  assert.match(await readFile(join(output, 'SYNC.md'), 'utf-8'), /vendor\/impeccable\/\.agents\/skills\/impeccable/)
})

test('applies a local patch only to the generated bundle and keeps the last good copy on mismatch', async () => {
  const root = await createTempDir('skills-repo-')
  const patch = 'design.patch'
  await createVendorSkill(root, 'design', 'design-source')
  await writeFile(join(root, patch), `diff --git a/notes.md b/notes.md
--- a/notes.md
+++ b/notes.md
@@ -1 +1 @@
-# design-source
+# Corrected guidance
`)
  const options = {
    root,
    resolveGitSha: async () => 'abc123',
    vendors: {
      design: {
        source: 'https://github.com/example/design',
        skills: { 'design-source': 'design-skill' },
        patches: { 'design-source': patch },
      },
    },
  }
  const upstream = join(root, 'vendor', 'design', 'skills', 'design-source', 'notes.md')
  const output = join(root, 'generated', 'design-skill')
  const [result] = await syncVendorSkills(options)
  assert.equal(result?.status, 'synced')
  assert.equal(await readFile(upstream, 'utf-8'), '# design-source\n')
  assert.equal(await readFile(join(output, 'notes.md'), 'utf-8'), '# Corrected guidance\n')
  const provenance = await readFile(join(output, 'SYNC.md'), 'utf-8')
  assert.match(provenance, /Local patch:\*\* `design\.patch`/)

  await writeFile(upstream, '# Changed upstream\n')
  await assert.rejects(() => syncVendorSkills(options), /Could not apply local patch design\.patch to design-skill/)
  assert.equal(await readFile(join(output, 'notes.md'), 'utf-8'), '# Corrected guidance\n')
  assert.equal(await readFile(join(output, 'SYNC.md'), 'utf-8'), provenance)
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
