import { execFile } from 'node:child_process'
import { lstat, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { parse } from 'yaml'
import { loadConfig } from '../lib/configLoader.ts'
import { repoRoot } from '../lib/utils.ts'
import { hash } from './storage.ts'
import { routingOutputs, routingPolicy, routingSources } from './routing.ts'

const exec = promisify(execFile)
const { installableSkills } = await loadConfig(repoRoot(), true)
const workflowSkills = ['commit', 'push', 'cpush', 'submit', 'create-pr', 'review-pr', 'create-issues', 'dcr']

export async function git(root: string, ...args: string[]) {
  return (await exec('git', args, { cwd: root, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } })).stdout
}

export async function snapshot(root: string, routing: boolean, sha?: string) {
  const patterns = routing ? routingSources : ['skills', 'rules']
  const paths = sha ? await git(root, 'ls-tree', '-r', '--name-only', sha, '--', ...patterns) : await git(root, 'ls-files', '--', ...patterns)
  const files: Record<string, string> = {}
  for (const path of [...paths.split('\n'), ...(routing ? routingOutputs : [])].sort()) {
    if (!(path.endsWith('.md') || (routing && path.endsWith('/agent.json'))) || path.includes('/evals/')) continue
    if (!sha && !(await lstat(join(root, path))).isFile()) throw new Error(`Expected regular file ${path}`)
    const text = sha ? await git(root, 'show', `${sha}:${path}`) : await readFile(join(root, path), 'utf8')
    const portable = routing ? text.replaceAll(root, '.').replaceAll('{{REPO_ROOT}}', '.') : text.replaceAll('{{REPO_ROOT}}/', '')
    files[path] = portable.replaceAll('](topics/', `](${dirname(path)}/topics/`)
  }
  if (routing) routingPolicy(files)
  return files
}

export function withoutSource(files: Record<string, string>, entry: string) {
  const prefix = `${dirname(entry)}/`
  return Object.fromEntries(Object.entries(files).filter(([path]) => !path.startsWith(prefix)))
}

export function bundle(files: Record<string, string>) {
  const catalog = []
  for (const [path, text] of Object.entries(files)) {
    const skill = /^skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1]
    if (!skill || !installableSkills.includes(skill)) continue
    const { name, description } = parse(text.split('---')[1])
    catalog.push({ name, description, path })
  }
  const workflows = catalog.filter(item => workflowSkills.includes(item.name))
  return { files, catalog, workflows, digest: hash(JSON.stringify(files)) }
}
