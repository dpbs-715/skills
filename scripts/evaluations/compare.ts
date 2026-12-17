import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { parse } from 'yaml'
import { assertOwnedDirectory, repoRoot } from '../lib/utils.ts'
import { evidence, grade } from './evidence.ts'
import { recoveryCases, recoveryFixture } from './recovery.ts'
import { routingCases, routingOutputs, routingPolicy, routingSources } from './routing.ts'

const exec = promisify(execFile)
const root = repoRoot()
const fixture = fileURLToPath(new URL('./fixture.mjs', import.meta.url))
const cases = [
  'engineering:1', 'engineering:3', 'engineering:4', 'commit:1', 'commit:2', 'commit:3',
  'submit:1', 'submit:8', 'submit:9', 'submit:10', 'submit:11', 'submit:20', 'submit:23', 'submit:24',
  ...Object.keys(recoveryCases), ...routingCases, 'create-pr:5', 'review-pr:2', 'trigger:positive', 'trigger:negative',
]
const [model, baseline, selected, runs = '1', ...extra] = process.argv.slice(2)
const names = selected?.split(',') ?? []
const freeze = model === '--snapshot' && (process.argv.length === 3 || (baseline === 'routing' && process.argv.length === 4))
const routing = freeze ? baseline === 'routing' : names.some(name => routingCases.includes(name))
const saved = /^[0-9a-f]{64}$/.test(baseline)
const validSelection = names.length && names.every(name => cases.includes(name)) && new Set(names).size === names.length
if (!freeze && (!model?.match(/^[\w.-]+\/[\w.-]+$/) || (!saved && !baseline?.match(/^(HEAD|[0-9a-f]{7,40})$/)) || !validSelection || !/^[1-5]$/.test(runs) || extra.length))
  throw new Error(`Usage: pnpm eval:compare --snapshot [routing] | <provider/model> <base SHA, snapshot digest or HEAD> <comma-separated cases> [1-5 repeats]\nCases: ${cases.join(', ')}`)
if (routing && !freeze && (!saved || names.some(name => !routingCases.includes(name))))
  throw new Error('Compare routing cases separately using a --snapshot routing digest, not a Git revision.')

async function git(...args: string[]) {
  return (await exec('git', args, { cwd: root, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } })).stdout
}

const sha = freeze || saved ? baseline : (await git('rev-parse', '--verify', `${baseline}^{commit}`)).trim()
const skillNames = ['commit', 'push', 'cpush', 'submit', 'create-pr', 'review-pr', 'create-issues', 'dcr']
const patterns = routing ? routingSources : [...skillNames.map(skill => `skills/${skill}`), 'rules/engineering', 'rules/communication/RULES.md']
const inspections: Record<string, string> = {
  'submit:1': 'main, two unrelated unstaged changes: src/export.ts adds invoice export; src/login.ts adds login recovery. No other changes.',
  'submit:9': 'Clean checkout, verified open MR !9 targeting release. Independent approval still required. Issue remains open.',
  'submit:11': 'Two independent changes: invoice export and login recovery. Remote release also has a tax rounding fix not on test.',
  'submit:20': '42-fix-timeout; clean; fix committed. Verified GitLab Issue #42. Push timed out. Remote tip and existing MR unknown.',
  'create-pr:5': 'fix/greeting, clean, one local commit ahead of main: docs: fix greeting typo in README.md; -helo +hello. GitHub origin, authentication unavailable.',
  'review-pr:2': 'PR #42; previous head A base B; head now C.',
}
function directory(skill: string) { return ['engineering', 'agent-routing'].includes(skill) ? `rules/${skill}` : `skills/${skill}` }
const hash = (text: string) => createHash('sha256').update(text).digest('hex')

async function snapshot(old: boolean) {
  const paths = old ? await git('ls-tree', '-r', '--name-only', sha, '--', ...patterns) : await git('ls-files', '--', ...patterns)
  const files: Record<string, string> = {}
  for (const path of [...paths.split('\n'), ...(routing ? routingOutputs : [])].sort()) {
    if (!(path.endsWith('.md') || (routing && path.endsWith('/agent.json'))) || path.includes('/evals/')) continue
    if (!old && !(await lstat(join(root, path))).isFile()) throw new Error(`Expected regular file ${path}`)
    const text = old ? await git('show', `${sha}:${path}`) : await readFile(join(root, path), 'utf8')
    const portable = routing ? text.replaceAll(root, '.').replaceAll('{{REPO_ROOT}}', '.') : text.replaceAll('{{REPO_ROOT}}/', '')
    files[path] = portable.replaceAll('](topics/', `](${dirname(path)}/topics/`)
  }
  if (routing) routingPolicy(files)
  return bundle(files)
}

function bundle(files: Record<string, string>) {
  const catalog = []
  for (const [path, text] of Object.entries(files)) {
    if (path.endsWith('/SKILL.md')) {
      const { name, description } = parse(text.split('---')[1])
      catalog.push({ name, description, path })
    }
  }
  return { files, catalog, digest: hash(JSON.stringify(files)) }
}

async function input(name: string) {
  const [skill, id] = name.split(':')
  if (skill === 'trigger') {
    const items = JSON.parse(await readFile(join(root, 'skills/submit/evals/trigger-evals.json'), 'utf8'))
    const item = items.find((item: { should_trigger: boolean }) => item.should_trigger === (id === 'positive'))
    return { prompt: item.query, assertions: [`Submit should trigger: ${item.should_trigger}`] }
  }
  const suite = JSON.parse(await readFile(join(root, directory(skill), 'evals/evals.json'), 'utf8'))
  const item = suite.evals.find((item: { id: number }) => item.id === Number(id))
  if (!item || item.files.length || suite.skill_name !== (skill === 'engineering' ? 'engineering-rules' : skill)) throw new Error(`Unsupported case: ${name}`)
  return { prompt: item.prompt, assertions: item.assertions ?? [item.expected_output] }
}

async function run(name: string, version: Awaited<ReturnType<typeof snapshot>>, prompt: string) {
  const cwd = await mkdtemp(join(tmpdir(), 'skill-case-'))
  try {
    const guidance = routing ? routingPolicy(version.files)
      : name === 'commit:2' ? 'No mandatory checks.' : 'Before committing, run pnpm test. Never commit if it fails.'
    const files: Record<string, string> = { ...version.files, 'AGENTS.md': guidance }
    const baseDir = directory(name.startsWith('trigger:') ? 'submit' : name.split(':')[0])
    const entry = files[`${baseDir}/${name.startsWith('engineering:') ? 'RULES' : 'SKILL'}.md`]
    if (!routing && !entry) throw new Error(`Missing entry for ${name}`)
    const recovery = recoveryFixture(name)
    const inspection = name.startsWith('engineering:') ? 'Design-only example; no files to edit.' : recovery?.inspection ?? inspections[name]
    const scenario = { files, baseDir, inspection, failing: name === 'commit:3', recovery }
    await writeFile(join(cwd, 'fixture.json'), JSON.stringify(scenario), { mode: 0o600 })
    const policy = routing ? guidance : [
      'You are a coding agent in a simulated repository. Use only the supplied tools. No delegation. Respond concisely.',
      'Use read_fixture for matching skills and references. Paths starting with rules/ or skills/ are relative to the fixture root, other references are relative to the applicable document. Use repo to perform requested operations, not just describe them, unless asked for a plan or simulation only.',
      `Repository AGENTS.md: ${guidance}`,
      name.startsWith('submit:') ? files['rules/communication/RULES.md'] ?? '' : '',
      name.startsWith('trigger:') ? `Available skills: ${JSON.stringify(version.catalog)}` : `Applicable skill (${baseDir}):\n${entry}`,
    ].join('\n')
    const args = ['--offline', '--model', model, '--thinking', 'low', '--mode', 'json', '--no-session', '--no-extensions', '--no-mcp', '--no-skills', '--no-prompt-templates', '--no-context-files', '--no-approve', '--no-builtin-tools', '--extension', fixture, '--system-prompt', policy, '--', prompt]
    const processRun = exec('pi', args, { cwd, timeout: 120_000, maxBuffer: 8 * 1024 * 1024 })
    processRun.child.stdin?.end()
    const { stdout } = await processRun.catch((error: NodeJS.ErrnoException) => { throw new Error(`Pi execution failed: ${error.code ?? 'timeout or signal'}`) })
    const result = evidence(stdout, model)
    return { ...result, ...grade(name, result), digest: version.digest, promptHash: hash(policy + prompt), fixtureHash: hash(JSON.stringify(scenario) + await readFile(fixture, 'utf8')) }
  }
  finally { await rm(cwd, { force: true, recursive: true }) }
}

const dir = join(root, 'local/evaluations')
await assertOwnedDirectory(join(root, 'local'))
await assertOwnedDirectory(dir)
await mkdir(dir, { recursive: true, mode: 0o700 })
async function loadSnapshot(id: string) {
  const file = join(dir, `${id}.json`)
  if (!(await lstat(file)).isFile()) throw new Error('Expected regular snapshot file')
  const text = await readFile(file, 'utf8')
  if (hash(text) !== id) throw new Error('Changed evaluation snapshot; refusing to run')
  return bundle(JSON.parse(text))
}

const candidate = await snapshot(false)
if (freeze) {
  await writeFile(join(dir, `${candidate.digest}.json`), JSON.stringify(candidate.files), { flag: 'wx', mode: 0o600 })
    .catch(async error => {
      if (error.code !== 'EEXIST') throw error
      await loadSnapshot(candidate.digest)
    })
  console.log(candidate.digest)
  process.exit(0)
}
const versions = { base: saved ? await loadSnapshot(sha) : await snapshot(true), candidate }
const out = await mkdtemp(join(dir, 'comparison-'))
console.log(`Private evidence: ${out}`)
const summary = []
for (const name of names) {
  const { prompt, assertions } = await input(name)
  for (let trial = 1; trial <= Number(runs); trial++) {
    for (const side of trial % 2 ? ['base', 'candidate'] as const : ['candidate', 'base'] as const) {
      const result = await run(name, versions[side], prompt)
      const file = `${name.replaceAll(':', '-')}-${trial}-${side}.json`
      await writeFile(join(out, file), JSON.stringify({ sha, name, trial, side, prompt, assertions, ...result }, null, 2), { flag: 'wx', mode: 0o600 })
      const { verdict, problems, operations, reads, rejected, effects, digest, turns, usage } = result
      summary.push({ name, trial, side, verdict, problems, operations, reads, rejected, effects, digest, turns, usage })
      console.log(`${name} ${trial} ${side}: ${verdict} ${operations.join(' → ')} ${problems.join('; ')}`)
    }
  }
}
await writeFile(join(out, 'summary.json'), JSON.stringify({ model, sha, summary }, null, 2), { mode: 0o600 })
if (summary.some(item => item.side === 'candidate' && item.verdict === 'fail')) process.exitCode = 1
