import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'

import { loadConfig } from '../lib/config.ts'
import { cleanupUnusedEntries } from '../commands/cleanup.ts'
import { linkAll, unlinkAll } from '../commands/link.ts'
import { createAgentLinks, removeAgentLinks, renderAgents } from '../lib/agents.ts'
import { localMarkdownReferences } from '../lib/markdownReferences.ts'
import { renderLocalInstallation, REPO_ROOT_TOKEN } from '../lib/skillRendering.ts'
import { validateSkills } from '../lib/validation.ts'
import { repoRoot } from '../lib/utils.ts'

const { agentOnlySkills, installableSkills, linkTargets, localSkillSources } = await loadConfig(repoRoot(), true)

async function fixture(skills: string[] = []): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'skills-agents-'))
  await mkdir(join(root, 'agents', 'reviewer'), { recursive: true })
  await mkdir(join(root, 'rules', 'engineering'), { recursive: true })
  await writeFile(join(root, 'rules', 'engineering', 'RULES.md'), '# Engineering Rules\n')
  await writeFile(join(root, 'agents', 'reviewer', 'AGENT.md'), '# Reviewer\n\nReview the assigned change.\n')
  await writeFile(join(root, 'agents', 'reviewer', 'agent.json'), JSON.stringify({
    name: 'reviewer',
    description: 'Reviews assigned changes.',
    rules: ['rules/engineering/RULES.md'],
    skills,
  }))
  return root
}

test('renders native agent definitions from one source', async () => {
  const root = await fixture(['dcr'])
  try {
    assert.deepEqual(await renderAgents(root), ['reviewer'])
    const claude = await readFile(join(root, 'generated/agents/claude/reviewer.md'), 'utf8')
    const kimi = await readFile(join(root, 'generated/agents/kimi-code/reviewer.md'), 'utf8')
    const opencode = await readFile(join(root, 'generated/agents/opencode/reviewer.md'), 'utf8')
    const pi = await readFile(join(root, 'generated/agents/pi/reviewer.md'), 'utf8')
    const antigravity = await readFile(join(root, 'generated/agents/antigravity/reviewer.md'), 'utf8')

    for (const content of [claude, kimi, opencode, pi, antigravity]) {
      assert.match(content, /name: reviewer/)
      assert.match(content, /Review the assigned change/)
      assert.match(content, /rules\/engineering\/RULES\.md/)
      assert.match(content, /dcr/)
      assert.match(content, /On-demand skills/)
      assert.match(content, /generated\/dcr\/SKILL\.md/)
      assert.doesNotMatch(content.split('---')[1], /^skills:/m)
    }
    assert.match(opencode, /mode: subagent/)
    assert.doesNotMatch(kimi, /mode: subagent/)
    assert.match(antigravity, /subagent: true\nmainAgent: false/)
    assert.ok(antigravity.includes(`[dcr](${root}/generated/dcr/SKILL.md)`))
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('rendering removes retired host formats from its owned output tree', async () => {
  const root = await fixture()
  const retired = join(root, 'generated/agents/gemini/reviewer.md')
  try {
    await mkdir(join(root, 'generated/agents/gemini'), { recursive: true })
    await writeFile(retired, '# Retired Gemini CLI agent\n')
    await renderAgents(root)
    await assert.rejects(readFile(retired), { code: 'ENOENT' })
    assert.match(await readFile(join(root, 'generated/agents/antigravity/reviewer.md'), 'utf8'), /subagent: true/)
    const result = await validateSkills({ root, agentOnlySkills: [], installableSkills: [], localSkillSources: [] })
    assert.deepEqual(result.issues, [])
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('an agent-only skill is rendered for its role but excluded from general skill targets', async () => {
  const root = await fixture()
  try {
    await writeFile(join(root, 'agents', 'reviewer', 'agent.json'), JSON.stringify({
      name: 'reviewer',
      description: 'Reviews assigned changes.',
      rules: [],
      skills: ['dcr'],
      agentOnlySkills: ['before-you-build'],
    }))
    await renderAgents(root)
    const claude = await readFile(join(root, 'generated/agents/claude/reviewer.md'), 'utf8')
    const kimi = await readFile(join(root, 'generated/agents/kimi-code/reviewer.md'), 'utf8')

    const index = await readFile(join(root, 'generated/agents/INDEX.md'), 'utf8')
    assert.ok(index.includes('On demand: dcr\n  Role only: before-you-build'))
    assert.ok(agentOnlySkills.includes('before-you-build'))
    for (const skill of agentOnlySkills) {
      assert.ok(!installableSkills.includes(skill))
      for (const target of linkTargets) {
        if (target.kind === 'skill')
          assert.ok(!target.include.includes(skill))
      }
    }
    assert.match(claude, /## Agent-only skills/)
    assert.match(claude, /generated\/before-you-build\/SKILL\.md/)
    assert.match(kimi, /generated\/before-you-build\/SKILL\.md/)
    assert.doesNotMatch(claude.split('---')[1], /before-you-build/)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('role index follows manifest changes, supports spaced paths, and is validated', async () => {
  const root = await fixture()
  const spacedRoot = `${root} with spaces`
  await rename(root, spacedRoot)
  const indexPath = join(spacedRoot, 'generated/agents/INDEX.md')
  const options = { root: spacedRoot, agentOnlySkills: [], installableSkills: [], localSkillSources: [] }
  try {
    await renderAgents(spacedRoot)
    const index = await readFile(indexPath, 'utf8')
    assert.match(index, /\*\*reviewer\*\*: Reviews assigned changes\./)
    assert.ok(index.includes(`[AGENT.md](<${spacedRoot}/agents/reviewer/AGENT.md>)`))
    assert.ok(index.includes(`Resolve rules from \`${spacedRoot}\``))
    assert.match(index, /Read together: .*AGENT\.md>\), rules\/engineering\/RULES\.md/)
    assert.doesNotMatch(index, /\[agent\.json\]/)
    assert.deepEqual((await validateSkills(options)).issues, [])

    const manifestPath = join(spacedRoot, 'agents/reviewer/agent.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    await writeFile(manifestPath, JSON.stringify({ ...manifest, description: 'Reviews API contracts.' }))
    assert.ok((await validateSkills(options)).issues.some(issue =>
      issue.path === 'generated/agents/INDEX.md' && issue.code === 'stale-generated-agent',
    ))
    await renderAgents(spacedRoot)
    assert.match(await readFile(indexPath, 'utf8'), /Reviews API contracts/)
    await rm(indexPath)
    assert.deepEqual((await validateSkills(options)).issues.map(issue => issue.code), ['missing-generated-agent'])
    await renderAgents(spacedRoot)
    assert.deepEqual((await validateSkills(options)).issues, [])
  }
  finally {
    await rm(spacedRoot, { recursive: true, force: true })
  }
})

test('routing entries lead to the full skill and generated role index, and unlink only their section', async () => {
  const root = await fixture()
  const source = localSkillSources.find(source => source.name === 'agent-routing')
  assert.ok(source && source.kind === 'document')
  const configured = linkTargets.find(target => target.kind === 'markdown-section' && target.section === 'agent-routing')
  assert.ok(configured && configured.kind === 'markdown-section')
  const host = join(root, 'host')
  const file = join(host, 'AGENTS.md')
  const original = '# User instructions\n\n<!-- skills-managed:project-workspaces:start -->\nDiscovery\n<!-- skills-managed:project-workspaces:end -->\n'
  try {
    await mkdir(join(root, 'rules/agent-routing'), { recursive: true })
    await writeFile(join(root, source.source), await readFile(join(repoRoot(), source.source)))
    await writeFile(join(root, configured.source), await readFile(join(repoRoot(), configured.source)))
    await mkdir(host)
    await writeFile(file, original)
    const options = { root, localSkillSources: [source], targets: [{ ...configured, file }] }
    await linkAll(options)
    const linked = await readFile(file, 'utf8')
    assert.ok(linked.startsWith(original))
    const skill = join(root, 'generated/agent-routing/SKILL.md')
    assert.ok(linked.includes(skill))
    assert.ok(linked.includes(join(root, 'generated/agents/INDEX.md')))
    assert.ok((await readFile(skill, 'utf8')).includes(`[role index](${root}/generated/agents/INDEX.md)`))
    assert.doesNotMatch(linked, /\{\{REPO_ROOT\}\}/)
    assert.match(await readFile(join(root, 'generated/agents/INDEX.md'), 'utf8'), /\*\*reviewer\*\*/)
    assert.equal((await linkAll(options))[0].status, 'exists')
    await unlinkAll(options)
    assert.equal(await readFile(file, 'utf8'), original)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('all engineering topics are reachable from the source and rendered entries', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'engineering rules-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  await cp(join(repoRoot(), 'rules/engineering'), join(root, 'rules/engineering'), { recursive: true })
  await renderLocalInstallation({ root, localSkillSources: localSkillSources.filter(source => source.name === 'engineering-rules') })
  const topics = join(root, 'rules/engineering/topics')
  const expected = (await readdir(topics)).filter(name => name.endsWith('.md')).map(name => join(topics, name)).sort()
  for (const file of ['rules/engineering/RULES.md', 'generated/engineering-rules/SKILL.md']) {
    const path = join(root, file)
    const links = localMarkdownReferences(await readFile(path, 'utf8'), path, root)
    assert.deepEqual(links.map(link => link.path).filter(path => dirname(path) === topics).sort(), expected)
  }
})

test('standalone before-you-build resolves its external scope rule without the checkout layout', async () => {
  const source = await readFile(join(repoRoot(), 'skills/before-you-build/SKILL.md'), 'utf8')
  const standalone = join(tmpdir(), 'standalone', 'SKILL.md')
  const root = join(tmpdir(), 'shared rules')
  const scope = join(root, 'rules/engineering/topics/build-what-is-needed.md')
  const links = localMarkdownReferences(source, standalone, root)
  assert.ok(links.some(link => link.path === scope))
})

test('engineering and product role links reach the same scope topic after a clean render', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'routing with spaces-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  for (const dir of ['agents/product-manager', 'rules/engineering', 'rules/problem-solving', 'skills/before-you-build'])
    await cp(join(repoRoot(), dir), join(root, dir), { recursive: true })
  await renderLocalInstallation({ root, localSkillSources: localSkillSources.filter(source => ['engineering-rules', 'before-you-build'].includes(source.name)) })

  async function follow(file: string, label: string) {
    const text = await readFile(file, 'utf8')
    const line = text.split('\n').find(line => line.includes(`[${label}](`))
    assert.ok(line, `${file} must link to ${label}`)
    // Runtime readers do not expand tokens, unlike the Markdown validator.
    assert.ok(!line.includes(REPO_ROOT_TOKEN))
    const [target] = localMarkdownReferences(line, file, root)
    assert.ok(target, `${file} must have a valid Markdown link to ${label}`)
    return target.path
  }
  const scope = join(root, 'rules/engineering/topics/build-what-is-needed.md')
  const engineering = join(root, 'generated/engineering-rules/SKILL.md')
  const routes = [
    await follow(engineering, 'Before You Build'),
    await follow(join(root, 'rules/engineering/RULES.md'), 'Before You Build'),
    await follow(join(root, 'generated/agents/pi/product-manager.md'), 'before-you-build'),
  ]
  const rendered = join(root, 'generated/before-you-build/SKILL.md')
  for (const risk of routes) assert.equal(risk, rendered)
  assert.equal(await follow(rendered, "Build What's Needed"), scope)
  assert.match(await readFile(scope, 'utf8'), /^# Build What's Needed/)
})

test('links only owned agent files and removes them safely', async () => {
  const root = await fixture()
  const target = await mkdtemp(join(tmpdir(), 'skills-agent-target-'))
  try {
    await renderAgents(root)
    await writeFile(join(target, 'foreign.md'), '# Foreign\n')
    const results = await createAgentLinks({ format: 'claude', names: ['reviewer'], root, target })
    assert.deepEqual(results, [{ name: 'reviewer.md', target, status: 'linked' }])
    assert.equal(await readlink(join(target, 'reviewer.md')), join(root, 'generated/agents/claude/reviewer.md'))
    assert.deepEqual(await removeAgentLinks({ format: 'claude', root, target }), [
      { name: 'reviewer.md', target, status: 'removed' },
    ])
    assert.equal(await readFile(join(target, 'foreign.md'), 'utf8'), '# Foreign\n')
  }
  finally {
    await rm(root, { recursive: true, force: true })
    await rm(target, { recursive: true, force: true })
  }
})

test('the link command installs and uninstalls an agent target', async () => {
  const root = await fixture()
  const configDir = await realpath(await mkdtemp(join(tmpdir(), 'skills-agent-config-')))
  const target = join(configDir, 'agents')
  const targets = [{ dir: target, format: 'opencode', kind: 'agent' }] as const
  try {
    const linked = await linkAll({ root, localSkillSources: [], targets })
    assert.deepEqual(linked, [{ name: 'reviewer.md', target, status: 'linked' }])
    assert.equal(await readlink(join(target, 'reviewer.md')), join(root, 'generated/agents/opencode/reviewer.md'))
    assert.deepEqual(await unlinkAll({ root, targets }), [
      { name: 'reviewer.md', target, status: 'removed' },
    ])
  }
  finally {
    await rm(root, { recursive: true, force: true })
    await rm(configDir, { recursive: true, force: true })
  }
})

test('rejects unknown skills in a role', async () => {
  const root = await fixture()
  try {
    await writeFile(join(root, 'agents', 'reviewer', 'agent.json'), JSON.stringify({
      name: 'reviewer',
      description: 'Reviews assigned changes.',
      rules: [],
      skills: ['missing-skill'],
    }))
    await assert.rejects(() => renderAgents(root), /Unknown skill missing-skill/)
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('invalid rule references and misspelled capability declarations fail before replacing role files', async () => {
  const root = await fixture()
  try {
    await renderAgents(root)
    const path = join(root, 'agents/reviewer/agent.json')
    const index = join(root, 'generated/agents/INDEX.md')
    const original = await readFile(index)
    const manifest = JSON.parse(await readFile(path, 'utf8'))
    for (const change of [{ rules: ['rules/missing.md'] }, { rules: ['rules/../agents/reviewer/AGENT.md'] }, { agentOnlySkill: ['dcr'] }]) {
      await writeFile(path, JSON.stringify({ ...manifest, ...change }))
      await assert.rejects(renderAgents(root), /reviewer\/agent.json/)
      assert.deepEqual(await readFile(index), original)
      const result = await validateSkills({ root, localSkillSources: [], agentOnlySkills: [], installableSkills: [] })
      assert.ok(result.issues.some(issue => issue.code === 'invalid-agent'))
    }
  }
  finally { await rm(root, { force: true, recursive: true }) }
})

test('validation reports stale generated role files', async () => {
  const root = await fixture()
  try {
    await renderAgents(root)
    await writeFile(join(root, 'generated/agents/pi/reviewer.md'), '# Stale\n')
    const result = await validateSkills({ root, agentOnlySkills: [], installableSkills: [], localSkillSources: [] })
    assert.deepEqual(result.issues.map(issue => issue.code), ['stale-generated-agent'])
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('skill cleanup preserves generated agents and their installed links', async () => {
  const root = await fixture()
  const target = join(root, 'tool-agents')
  try {
    await renderAgents(root)
    await createAgentLinks({ format: 'claude', names: ['reviewer'], root, target })
    const roleContent = await readFile(join(target, 'reviewer.md'), 'utf8')
    await mkdir(join(root, 'generated', 'retired-skill'))
    const options = { root, installableSkills: [], localSkillSources: [], vendors: {} }

    const preview = await cleanupUnusedEntries(options)
    assert.deepEqual(preview.skills, [{ name: 'retired-skill', status: 'would-remove' }])
    const result = await cleanupUnusedEntries({ ...options, yes: true })
    assert.deepEqual(result.skills, [{ name: 'retired-skill', status: 'removed' }])
    assert.equal(await readFile(join(target, 'reviewer.md'), 'utf8'), roleContent)
    const validation = await validateSkills({ root, agentOnlySkills: [], installableSkills: [], localSkillSources: [] })
    assert.deepEqual(validation.issues, [])
  }
  finally {
    await rm(root, { recursive: true, force: true })
  }
})

for (const change of ['rename', 'delete-all'] as const) {
  test(`validation detects retired generated agents after ${change}, and linking removes them`, async () => {
    const root = await fixture()
    const target = join(root, 'tool-agents')
    const targets = [{ dir: target, format: 'claude', kind: 'agent' }] as const
    const validationOptions = { root, agentOnlySkills: [], installableSkills: [], localSkillSources: [] }
    try {
      await linkAll({ root, localSkillSources: [], targets })
      if (change === 'rename') {
        await rename(join(root, 'agents', 'reviewer'), join(root, 'agents', 'auditor'))
        const manifestPath = join(root, 'agents', 'auditor', 'agent.json')
        const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
        await writeFile(manifestPath, JSON.stringify({ ...manifest, name: 'auditor' }))
      }
      else {
        await rm(join(root, 'agents'), { recursive: true })
      }

      const before = await validateSkills(validationOptions)
      assert.equal(before.ok, false)
      assert.deepEqual(before.issues.filter(issue => issue.code === 'unexpected-generated-agent').map(issue => issue.path).sort(), [
        ...(change === 'delete-all' ? ['generated/agents/INDEX.md'] : []),
        'generated/agents/antigravity/reviewer.md',
        'generated/agents/claude/reviewer.md',
        'generated/agents/kimi-code/reviewer.md',
        'generated/agents/opencode/reviewer.md',
        'generated/agents/pi/reviewer.md',
      ])
      if (change === 'rename')
        assert.equal(before.issues.filter(issue => issue.code === 'missing-generated-agent').length, 5)

      await linkAll({ root, localSkillSources: [], targets })
      assert.deepEqual((await validateSkills(validationOptions)).issues, [])
      await assert.rejects(readlink(join(target, 'reviewer.md')), { code: 'ENOENT' })
      if (change === 'rename')
        assert.match(await readFile(join(target, 'auditor.md'), 'utf8'), /name: auditor/)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  })
}
