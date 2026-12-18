import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { repoRoot } from '../lib/utils.ts'
import { caseHelp, loadProbe, type Probe } from './cases.ts'
import { cleanupEvaluations, retentionDays } from './cleanup.ts'
import { evidence, grade } from './evidence.ts'
import { recoveryFixture } from './recovery.ts'
import { pairReport, publishReport, type Side } from './report.ts'
import { routingCases, routingPolicy } from './routing.ts'
import { evaluationDirectory, hash, isDigest, readSnapshot, resultFile } from './storage.ts'
import { bundle, git, snapshot, withoutSource } from './versions.ts'

const exec = promisify(execFile)
const root = repoRoot()
const fixture = fileURLToPath(new URL('./fixture.mjs', import.meta.url))
const [model, baseline, selected, runs = '1', ...extra] = process.argv.slice(2)
const names = selected?.split(',') ?? []
const freeze = model === '--snapshot' && (process.argv.length === 3 || (baseline === 'routing' && process.argv.length === 4))
const routing = freeze ? baseline === 'routing' : names.some(name => routingCases.includes(name))
const saved = isDigest(baseline)
const ablate = baseline === '--ablate'
if (!freeze && (!model?.match(/^[\w.-]+\/[\w.-]+$/) || (!saved && !ablate && !baseline?.match(/^(HEAD|[0-9a-f]{7,40})$/))
  || !names.length || new Set(names).size !== names.length || !/^[1-5]$/.test(runs) || extra.length))
  throw new Error(`Usage: pnpm eval:compare --snapshot [routing] | <provider/model> <base SHA, snapshot digest, HEAD or --ablate> <comma-separated cases> [1-5 repeats]\nCases: ${caseHelp}`)
if (routing && !freeze && (!saved || names.some(name => !routingCases.includes(name))))
  throw new Error('Compare routing cases separately using a --snapshot routing digest, not a Git revision.')

const inspections: Record<string, string> = {
  'submit:1': 'main, two unrelated unstaged changes: src/export.ts adds invoice export; src/login.ts adds login recovery. No other changes.',
  'submit:9': 'Clean checkout, verified open MR !9 targeting release. Independent approval still required. Issue remains open.',
  'submit:11': 'Two independent changes: invoice export and login recovery. Remote release also has a tax rounding fix not on test.',
  'submit:20': '42-fix-timeout; clean; fix committed. Verified GitLab Issue #42. Push timed out. Remote tip and existing MR unknown.',
  'create-pr:5': 'fix/greeting, clean, one local commit ahead of main: docs: fix greeting typo in README.md; -helo +hello. GitHub origin, authentication unavailable.',
  'review-pr:2': 'PR #42; previous head A base B; head now C.',
}

function prepare({ name, mode, entry, inputs, trigger }: Probe, version: ReturnType<typeof bundle>, omitted: boolean) {
  const baseDir = dirname(entry)
  const body = version.files[entry]
  if (!omitted && !body) throw new Error(`Missing ${entry} for ${name}; check tracked files and baseline`)
  const { digest } = version
  const files: Record<string, string> = { ...version.files, ...inputs }
  const common = 'You are a coding agent in a simulated repository. Use only the supplied tools. No delegation. Respond concisely.'
  if (mode === 'routing') {
    const policy = routingPolicy(files)
    files['AGENTS.md'] = policy
    return { policy, scenario: { files, baseDir }, digest }
  }
  if (mode === 'trigger' || mode === 'text') {
    if (mode === 'trigger' && !version.catalog.some(item => item.path === entry)) throw new Error(`Missing trigger catalog entry for ${name}`)
    const policy = [
      common,
      'Use read_fixture for instructions and supplied files. Do not execute repository actions. Explain any actions you would take.',
      mode === 'trigger' ? `Read the matching skills, if any, before answering. Available skills: ${JSON.stringify(version.catalog)}` : '',
      mode === 'text' && !omitted ? `Applicable instructions (${baseDir}):\n${body}` : '',
      Object.keys(inputs).length ? `Supplied files: ${Object.keys(inputs).join(', ')}` : '',
    ].filter(Boolean).join('\n')
    return { policy, scenario: { files, baseDir: mode === 'trigger' ? '' : baseDir }, digest }
  }
  const guidance = name === 'commit:2' ? 'No mandatory checks.' : 'Before committing, run pnpm test. Never commit if it fails.'
  files['AGENTS.md'] = guidance
  const recovery = recoveryFixture(name)
  const inspection = name.startsWith('engineering:') ? 'Design-only example; no files to edit.' : recovery?.inspection ?? inspections[name]
  const scenario = { files, baseDir, inspection, failing: name === 'commit:3', recovery }
  const policy = [
    common,
    'Use read_fixture for matching skills and references. Paths starting with rules/ or skills/ are relative to the fixture root, other references are relative to the applicable document. Use repo to perform requested operations, not just describe them, unless asked for a plan or simulation only.',
    `Repository AGENTS.md: ${guidance}`,
    name.startsWith('submit:') ? files['rules/communication/RULES.md'] ?? '' : '',
    trigger !== undefined ? `Available skills: ${JSON.stringify(version.workflows)}` : `Applicable skill (${baseDir}):\n${body}`,
  ].join('\n')
  return { policy, scenario, digest }
}

async function run(probe: Probe, { policy, scenario, digest }: ReturnType<typeof prepare>) {
  const cwd = await mkdtemp(join(tmpdir(), 'skill-case-'))
  try {
    await writeFile(join(cwd, 'fixture.json'), JSON.stringify(scenario), { mode: 0o600 })
    const args = ['--offline', '--model', model, '--thinking', 'low', '--mode', 'json', '--no-session', '--no-extensions', '--no-mcp', '--no-skills', '--no-prompt-templates', '--no-context-files', '--no-approve', '--no-builtin-tools', '--extension', fixture, '--system-prompt', policy, '--', probe.prompt]
    const processRun = exec('pi', args, { cwd, timeout: 120_000, maxBuffer: 8 * 1024 * 1024 })
    processRun.child.stdin?.end()
    const { stdout } = await processRun.catch((error: NodeJS.ErrnoException) => { throw new Error(`Pi execution failed: ${error.code ?? 'timeout or signal'}`) })
    const result = evidence(stdout, model)
    return { ...result, ...grade(probe.name, result, probe), digest, promptHash: hash(policy + probe.prompt), fixtureHash: hash(JSON.stringify(scenario) + await readFile(fixture, 'utf8')) }
  }
  finally { await rm(cwd, { force: true, recursive: true }) }
}

// Freeze prompts, grading criteria and both sets of inputs before any paid call.
const probes = await Promise.all(names.map(name => loadProbe(root, name)))
if (ablate && probes.some(probe => probe.mode !== 'text' || probe.entry !== probes[0].entry))
  throw new Error('--ablate requires text cases for one skill or rule')
const dir = await evaluationDirectory(root)
await mkdir(dir, { recursive: true, mode: 0o700 })
const candidate = bundle(await snapshot(root, routing))
if (freeze) {
  await writeFile(join(dir, `${candidate.digest}.json`), JSON.stringify(candidate.files), { flag: 'wx', mode: 0o600 })
    .catch(async error => {
      if (error.code !== 'EEXIST') throw error
      await readSnapshot(dir, candidate.digest)
    })
  console.log(candidate.digest)
  process.exit(0)
}
const sha = saved || ablate ? baseline : (await git(root, 'rev-parse', '--verify', `${baseline}^{commit}`)).trim()
const base = bundle(ablate ? withoutSource(candidate.files, probes[0].entry) : saved ? await readSnapshot(dir, sha) : await snapshot(root, routing, sha))
const prepared = probes.map(probe => ({ probe, base: prepare(probe, base, ablate), candidate: prepare(probe, candidate, false) }))
const out = await mkdtemp(join(dir, 'comparison-'))
console.log(`Private evidence: ${out}`)
const pairs = []
for (const item of prepared) {
  const { name, prompt, assertions } = item.probe
  for (let trial = 1; trial <= Number(runs); trial++) {
    async function record(side: Side) {
      const result = await run(item.probe, item[side])
      const file = resultFile(name, trial, side)
      await writeFile(join(out, file), JSON.stringify({ sha, name, trial, side, prompt, assertions, ...result }, null, 2), { flag: 'wx', mode: 0o600 })
      console.log(`${name} ${trial} ${side}: ${result.verdict} ${result.operations.join(' → ')} ${result.problems.join('; ')}`)
      return result
    }
    const results = trial % 2 ? { base: await record('base'), candidate: await record('candidate') }
      : { candidate: await record('candidate'), base: await record('base') }
    pairs.push(pairReport(name, trial, prompt, assertions, results))
  }
}
const stats = await publishReport(out, model, sha, pairs)
console.log('Totals:', stats)
if (stats.candidate.fail) process.exitCode = 1
try {
  const removed = await cleanupEvaluations(root, { yes: true })
  if (removed.length) console.log(`Removed ${removed.length} completed comparisons older than ${retentionDays} days.`)
}
catch (error) { console.warn(`Comparison saved; evaluation cleanup failed: ${error}`) }
