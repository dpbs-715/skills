import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

import { run as runValidate } from '../commands/validate.ts'
import type { LocalSkillSource } from '../lib/metaTypes.ts'
import { renderLocalSkillSources, REPO_ROOT_TOKEN } from '../lib/skillRendering.ts'
import { type ValidationOptions, validateSkills } from '../lib/validation.ts'

const temporaryPaths: string[] = []
const skillName = 'engineering-rules'
const defaultRuleSource = 'rules/engineering/RULES.md'

async function createTempDir(prefix: string): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), prefix))
  temporaryPaths.push(path)
  return path
}

async function writeRepoFile(root: string, relPath: string, content: string): Promise<void> {
  const path = join(root, relPath)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
}

function sourceSkill(ruleSource = defaultRuleSource): string {
  return `---
name: ${skillName}
description: Use when testing validation.
---

# Engineering Rules

Read \`${REPO_ROOT_TOKEN}/${ruleSource}\`.
`
}

async function createValidRepo({
  localSkillSources,
  ruleSource = defaultRuleSource,
  writeRule = true,
}: {
  localSkillSources?: readonly LocalSkillSource[]
  ruleSource?: string
  writeRule?: boolean
} = {}): Promise<{ options: ValidationOptions, root: string }> {
  const root = await createTempDir('skills-validate-')
  const source = sourceSkill(ruleSource)

  await writeRepoFile(root, join('skills', skillName, 'SKILL.md'), source)
  await writeRepoFile(
    root,
    join('generated', skillName, 'SKILL.md'),
    source.replaceAll(REPO_ROOT_TOKEN, root),
  )
  if (writeRule)
    await writeRepoFile(root, ruleSource, '# Rule\n')

  return {
    root,
    options: {
      agentOnlySkills: [],
      installableSkills: [skillName],
      localSkillSources: localSkillSources ?? [{
        kind: 'directory',
        name: skillName,
        path: join('skills', skillName),
      }],
      root,
    },
  }
}

function issueCodes(result: Awaited<ReturnType<typeof validateSkills>>): string[] {
  return result.issues.map(issue => issue.code).sort()
}

async function captureLogs(action: () => Promise<void>): Promise<string[]> {
  const logs: string[] = []
  const originalLog = console.log
  console.log = (message?: unknown, ...optionalParams: unknown[]) => {
    logs.push([message, ...optionalParams].map(String).join(' '))
  }

  try {
    await action()
  }
  finally {
    console.log = originalLog
  }

  return logs
}

test('validateSkills passes for a current generated skill set', async () => {
  const { options } = await createValidRepo()

  const result = await validateSkills(options)

  assert.deepEqual(result, { issues: [], ok: true })
})

test('run prints a clear success message', async () => {
  const { options } = await createValidRepo()

  const logs = await captureLogs(() => runValidate([], options))

  assert.deepEqual(logs, ['Validation passed.'])
})

test('reports a missing configured directory skill', async () => {
  const { options, root } = await createValidRepo()
  await rm(join(root, 'skills', skillName, 'SKILL.md'), { force: true })

  const result = await validateSkills(options)

  assert.equal(result.ok, false)
  assert.deepEqual(issueCodes(result), ['missing-directory-skill'])
  assert.equal(result.issues[0].path, join('skills', skillName, 'SKILL.md'))
})

test('reports a stale generated skill', async () => {
  const { options, root } = await createValidRepo()
  await writeRepoFile(
    root,
    join('generated', skillName, 'SKILL.md'),
    `---
name: ${skillName}
description: Use when testing validation.
---

# Stale
`,
  )

  const result = await validateSkills(options)

  assert.equal(result.ok, false)
  assert.deepEqual(issueCodes(result), ['stale-generated-skill'])
})

test('detects a changed reference even when the generated SKILL.md remains current', async () => {
  const { options, root } = await createValidRepo()
  const reference = join('skills', skillName, 'references', 'nested', 'guide.md')
  await writeRepoFile(root, reference, `Use ${REPO_ROOT_TOKEN}/README.md\n`)
  await renderLocalSkillSources(options)
  assert.equal((await validateSkills(options)).ok, true)

  await writeRepoFile(root, reference, '# Updated guide\n')
  const result = await validateSkills(options)
  assert.deepEqual(issueCodes(result), ['stale-generated-resource'])
  assert.equal(result.issues[0].path, join('generated', skillName, 'references', 'nested', 'guide.md'))

  await renderLocalSkillSources(options)
  assert.equal((await validateSkills(options)).ok, true)
})

test('detects a missing script and corrupted binary resource', async () => {
  const { options, root } = await createValidRepo()
  await writeRepoFile(root, join('skills', skillName, 'scripts', 'helper.mjs'), 'export const value = 1\n')
  const binaryPath = join('skills', skillName, 'asset.bin')
  await writeFile(join(root, binaryPath), Buffer.from([0xff, 0, 1]))
  await renderLocalSkillSources(options)
  await rm(join(root, 'generated', skillName, 'scripts', 'helper.mjs'))
  await writeFile(join(root, 'generated', skillName, 'asset.bin'), Buffer.from([0xfe, 0, 1]))

  const result = await validateSkills(options)
  assert.deepEqual(issueCodes(result), ['missing-generated-resource', 'stale-generated-resource'])
})

test('detects retired generated resources and rendering removes them', async () => {
  const { options, root } = await createValidRepo()
  const reference = join('skills', skillName, 'references', 'retired.md')
  await writeRepoFile(root, reference, '# Retired\n')
  await renderLocalSkillSources(options)
  await rm(join(root, reference))

  assert.deepEqual(issueCodes(await validateSkills(options)), ['unexpected-generated-resource'])
  await renderLocalSkillSources(options)
  assert.equal((await validateSkills(options)).ok, true)
})

test('reports discovered skill frontmatter problems', async () => {
  const root = await createTempDir('skills-validate-')
  await writeRepoFile(root, join('generated', 'missing-frontmatter', 'SKILL.md'), '# Missing\n')
  await writeRepoFile(
    root,
    join('generated', 'name-mismatch', 'SKILL.md'),
    `---
name: other-name
description: Use when testing validation.
---
`,
  )

  const result = await validateSkills({
    agentOnlySkills: [],
    installableSkills: [],
    localSkillSources: [],
    root,
  })

  assert.equal(result.ok, false)
  assert.deepEqual(issueCodes(result), ['missing-frontmatter', 'skill-name-mismatch', 'unexpected-generated-skill', 'unexpected-generated-skill'])
})

test('rejects malformed YAML, duplicate keys, non-mappings, and non-string fields', async () => {
  for (const [frontmatter, code] of [
    ['name: sample\ndescription: [unterminated', 'invalid-frontmatter'],
    ['name: sample\nname: other\ndescription: Test', 'invalid-frontmatter'],
    ['- sample', 'invalid-frontmatter'],
    ['name: sample\ndescription: true', 'invalid-frontmatter-field'],
    ['name: sample\ndescription: []', 'invalid-frontmatter-field'],
    ['name: sample\ndescription: "   "', 'invalid-frontmatter-field'],
  ]) {
    const root = await createTempDir('skills-validate-')
    await writeRepoFile(root, 'generated/sample/SKILL.md', `---\n${frontmatter}\n---\n`)
    const result = await validateSkills({ root, localSkillSources: [], installableSkills: [], agentOnlySkills: [] })
    assert.deepEqual(issueCodes(result), [code, 'unexpected-generated-skill'], frontmatter)
  }
})

test('accepts folded YAML descriptions and safely renders punctuation in document metadata', async () => {
  const root = await createTempDir('skills-validate-')
  await writeRepoFile(root, 'skills/sample/SKILL.md', '---\nname: sample\ndescription: >-\n  Multi-line description:\n  second line.\n---\n')
  const source: LocalSkillSource = {
    kind: 'document', name: 'document', source: 'rules/entry.md', title: 'Entry',
    description: 'Use when testing: "quoted" metadata.', shortDescription: 'Short: description', instructions: [],
  }
  await writeRepoFile(root, source.source, '# Entry\n')
  const localSkillSources: LocalSkillSource[] = [source, { kind: 'directory', name: 'sample', path: 'skills/sample' }]
  await renderLocalSkillSources({ root, localSkillSources })
  const result = await validateSkills({ root, localSkillSources, installableSkills: [], agentOnlySkills: [] })
  assert.deepEqual(result, { issues: [], ok: true })
})

test('reports loose generated files and stale contents in document packages', async () => {
  const root = await createTempDir('skills-validate-')
  const source: LocalSkillSource = {
    kind: 'document', name: 'document', title: 'Entry', source: 'rules/entry.md', description: 'Test.', instructions: [],
  }
  await writeRepoFile(root, source.source, '# Entry\n')
  await renderLocalSkillSources({ root, localSkillSources: [source] })
  await writeRepoFile(root, 'generated/old.md', 'stale')
  await writeRepoFile(root, 'generated/document/old.txt', 'stale')
  const result = await validateSkills({ root, localSkillSources: [source], agentOnlySkills: [], installableSkills: ['document'] })
  assert.deepEqual(result.issues.map(issue => issue.path).sort(), ['generated/document/old.txt', 'generated/old.md'])
  assert.equal(result.ok, false)
})

test('validates rule cases beside RULES.md without publishing them in the generated skill', async () => {
  const root = await createTempDir('skills-validate-')
  const rule: LocalSkillSource = {
    kind: 'document', name: skillName, source: defaultRuleSource, title: 'Engineering', description: 'Test.', instructions: [],
  }
  const options = { root, localSkillSources: [rule], agentOnlySkills: [], installableSkills: [skillName] }
  await writeRepoFile(root, rule.source, '# Engineering\n')
  const path = 'rules/engineering/evals/evals.json'
  await writeRepoFile(root, path, JSON.stringify({
    skill_name: skillName,
    evals: [{ id: 1, prompt: 'Review the patch.', expected_output: 'Find the bug.', files: ['evals/sample.diff'] }],
  }))
  await renderLocalSkillSources(options)
  const result = await validateSkills(options)
  assert.deepEqual(issueCodes(result), ['invalid-evaluation'])
  assert.equal(result.issues[0].path, path)

  await writeRepoFile(root, 'rules/engineering/evals/sample.diff', '+ change\n')
  assert.deepEqual(await validateSkills(options), { issues: [], ok: true })
})

test('reports missing inline and reference-style Markdown destinations in both bundles', async () => {
  const { root, options } = await createValidRepo()
  await writeRepoFile(root, 'skills/engineering-rules/references/guide.md', '[Missing](missing.md#part)\n[Named][guide]\n\n[guide]: <missing space.md> "Title"\n')
  await renderLocalSkillSources(options)
  const result = await validateSkills(options)
  assert.deepEqual(issueCodes(result), Array(4).fill('missing-markdown-reference'))
})

test('rejects broken symlinks used as Markdown destinations', async () => {
  const { root, options } = await createValidRepo()
  await symlink('missing.md', join(root, 'rules', 'broken.md'))
  await writeRepoFile(root, 'skills/engineering-rules/SKILL.md', `${sourceSkill()}\n[Broken](${REPO_ROOT_TOKEN}/rules/broken.md)\n`)
  await renderLocalSkillSources(options)
  assert.deepEqual(issueCodes(await validateSkills(options)), ['missing-markdown-reference', 'missing-markdown-reference'])
})

test('accepts local links with spaces, titles, escaped parentheses, and fragments; ignores code examples and remote links', async () => {
  const { root, options } = await createValidRepo()
  await writeRepoFile(root, 'skills/engineering-rules/references/with space.md', '# Space\n')
  await writeRepoFile(root, 'skills/engineering-rules/references/guide(v2).md', '# Guide\n')
  await writeRepoFile(root, 'skills/engineering-rules/references/links.md', [
    '[Space](<with space.md#heading> "Title")',
    '[Encoded](with%20space.md)',
    '[Balanced](guide(v2).md)',
    '[Escaped](guide\\(v2\\).md)',
    '[Named][guide]',
    '[guide]: <with space.md> "Title"',
    '[Remote](https://example.com/missing.md)',
    '[Mail](mailto:someone@example.com)',
    '[Fragment](#section)',
    '`[Example](missing.md)`',
    '```md', '[Example](missing.md)', '```', '',
  ].join('\n'))
  await renderLocalSkillSources(options)
  assert.deepEqual(await validateSkills(options), { issues: [], ok: true })
})

test('reports a missing configured document source', async () => {
  const { options } = await createValidRepo({
    localSkillSources: [{
      description: 'Use when testing validation.',
      instructions: ['Read only relevant details.'],
      kind: 'document',
      name: skillName,
      source: 'rules/missing/RULES.md',
      title: 'Missing Rules',
    }],
  })

  const result = await validateSkills(options)

  assert.equal(result.ok, false)
  assert.deepEqual(issueCodes(result), ['missing-document-source'])
  assert.equal(result.issues[0].path, 'rules/missing/RULES.md')
})

test('reports a missing configured installable skill', async () => {
  const root = await createTempDir('skills-validate-')

  const result = await validateSkills({
    agentOnlySkills: [],
    installableSkills: [skillName],
    localSkillSources: [],
    root,
  })

  assert.equal(result.ok, false)
  assert.deepEqual(issueCodes(result), ['missing-installable-skill'])
})

test('reports a missing configured agent-only skill', async () => {
  const root = await createTempDir('skills-validate-')

  const result = await validateSkills({
    agentOnlySkills: ['role-specialty'],
    installableSkills: [],
    localSkillSources: [],
    root,
  })

  assert.deepEqual(issueCodes(result), ['missing-agent-only-skill'])
  assert.equal(result.issues[0].path, 'generated/role-specialty/SKILL.md')
})

test('reports missing repo absolute paths in source and generated skills', async () => {
  const { options } = await createValidRepo({
    ruleSource: 'rules/missing/RULES.md',
    writeRule: false,
  })

  const result = await validateSkills(options)

  assert.equal(result.ok, false)
  assert.deepEqual(issueCodes(result), ['missing-absolute-path', 'missing-absolute-path'])
  assert.deepEqual(
    result.issues.map(issue => issue.path).sort(),
    [
      join('generated', skillName, 'SKILL.md'),
      join('skills', skillName, 'SKILL.md'),
    ],
  )
})

test.after(async () => {
  await Promise.all(temporaryPaths.map(path => rm(path, { recursive: true, force: true })))
})
