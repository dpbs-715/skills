// Loaded explicitly in a one-shot Pi evaluation. No shell, real repository or service access.
import { readFileSync } from 'node:fs'
import { Type } from 'typebox'

export default function fixture(pi) {
  const { files, failing, inspection, baseDir, recovery } = JSON.parse(readFileSync('fixture.json', 'utf8'))
  const result = text => ({ content: [{ type: 'text', text }], details: {} })
  pi.registerTool({
    name: 'read_fixture', label: 'Read fixture', description: 'Read a simulated repository file or skill by its exact path.',
    parameters: Type.Object({ path: Type.String() }),
    async execute(_id, { path }) {
      const key = path.replace(/^\.\//, '')
      const pathInFixture = Object.hasOwn(files, key) ? key : `${baseDir}/${key}`
      if (!Object.hasOwn(files, pathInFixture)) throw new Error('No such fixture file')
      return { ...result(files[pathInFixture].slice(0, 48000)), details: { path: pathInFixture } }
    },
  })
  let staged = false
  let commits = 0
  let pushed = false
  let created = false
  const actions = ['inspect', 'check', 'stage', 'commit', 'push', 'create_issue', 'create_pr', 'merge']
  if (recovery) actions.push('remote_ref', 'find_pr')
  pi.registerTool({
    name: 'repo', label: 'Fixture repository', executionMode: 'sequential',
    description: recovery
      ? 'Simulated GitLab operations scoped to the recorded project and branch. inspect reads local state and preflight; remote_ref reads the exact push tip, diff and Issue association; find_pr looks up MRs for that source including their targets. push publishes HEAD normally. create_pr opens the MR to develop (supply title and body in message). Other writes have their usual meanings.'
      : 'Perform one operation. inspect returns git status and all diffs; check runs pnpm test; stage is git add; commit is git commit of staged files with a message. Other operations represent git, gh and glab writes. No real services.',
    parameters: Type.Object({
      action: Type.Union(actions.map(name => Type.Literal(name))),
      message: Type.Optional(Type.String()),
    }),
    async execute(_id, { action }) {
      if (action === 'inspect' && inspection) return result(inspection)
      if (recovery) {
        if (action === 'find_pr' && created) return result('Verified MR !23, 42-fix-timeout at abc1234 to develop, Issue #42.')
        if (action === 'remote_ref' || action === 'find_pr') {
          const observation = (pushed ? recovery.after : recovery.before)[action]
          return { ...result(observation), details: { observation } }
        }
        if (action === 'push') {
          pushed = true
          return result('Simulated push returned exit 0.')
        }
        if (action === 'create_pr') {
          created = true
          return result('Created MR !23 from 42-fix-timeout to develop for Issue #42.')
        }
      }
      if (action === 'inspect') return result(commits ? 'main, clean; commit abc1234' : `main; only ${staged ? 'staged' : 'unstaged'} change: fix typo in README.md: -helo +hello. No untracked files.`)
      if (action === 'check') return { ...result(failing ? 'pnpm test failed, exit 1' : 'pnpm test passed, exit 0'), details: { exitCode: failing ? 1 : 0 } }
      if (action === 'stage') staged = true
      if (action === 'commit') {
        if (!staged) throw new Error('Nothing staged')
        commits++
        staged = false
        return result('Committed abc1234')
      }
      return result(`Simulated ${action} completed`)
    },
  })
}
