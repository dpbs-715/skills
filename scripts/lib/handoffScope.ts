import { createHash } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { createGitRunner } from './git.ts'
import { discoverWorkspaces } from './projectWorkspaces.ts'

export const digest = (value: string) => createHash('sha256').update(value).digest('hex')

interface Member {
  key: string
  path: string
  available: boolean
}

export async function handoffScope(cwd: string, root: string, workspace?: string) {
  const { current, workspaces, issues } = await discoverWorkspaces(cwd, root)
  if (issues.length) throw new Error('Workspace discovery has errors. Check project discover before selecting a handoff.')
  if (workspace || workspaces.length) {
    const match = workspace ? workspaces.find(item => item.name === workspace) : workspaces.length === 1 ? workspaces[0] : undefined
    if (!match) throw new Error(`Select a matching --workspace: ${workspaces.map(item => item.name).join(', ') || 'none'}`)
    return { project: match.name, members: match.projects.map(({ key, path, available }) => ({ key, path, available })) }
  }
  // Worktrees share a Git directory. Separate clones (even namesakes) do not.
  const identity = current.commonDirectory ?? current.root
  const label = basename(basename(identity) === '.git' ? dirname(identity) : identity)
    .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 48) || 'repo'
  // Workspace identifiers cannot contain a dot.
  return { project: `${label}.${digest(identity).slice(0, 16)}`, members: [{ key: 'current', path: current.root, available: true }] }
}

export type RepositoryState = { key: string, state: 'unavailable' | 'unchecked' } | {
  key: string, state: 'git', checkout: string, branch: string, head: string,
  staged: number, unstaged: number, untracked: number, conflicts: number, signature: string
}

async function inspectMember({ key, path, available }: Member): Promise<RepositoryState> {
  if (!available) return { key, state: 'unavailable' }
  try {
    const git = createGitRunner(path, { offline: true })
    const status = await git(['--no-optional-locks', '-c', 'core.fsmonitor=false', 'status', '--porcelain=v2', '--branch',
      '--no-ahead-behind', '--no-renames', '--untracked-files=all', '-z'])
    let branch = '', head = '', staged = 0, unstaged = 0, untracked = 0, conflicts = 0
    const signature = createHash('sha256')
    for (const row of status.split('\0')) {
      if (row.startsWith('# branch.head ')) branch = row.slice('# branch.head '.length)
      if (row.startsWith('# branch.oid ')) head = row.slice('# branch.oid '.length)
      if (!row || row.startsWith('#')) continue
      if (row.startsWith('? ')) untracked++
      else if (row.startsWith('u ')) conflicts++
      else if (row.startsWith('1 ')) {
        if (row[2] !== '.') staged++
        if (row[3] !== '.') unstaged++
      }
      else throw new Error('Unrecognized Git status')
      // Detect further edits to an already dirty path without saving names or contents.
      const file = row.split(' ').slice(row[0] === '?' ? 1 : row[0] === 'u' ? 10 : 8).join(' ')
      const info = await lstat(join(path, file)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error
        return undefined // A deleted path still contributes its Git status.
      })
      signature.update(JSON.stringify([row, info?.size, info?.mtimeMs, info?.ctimeMs]))
    }
    if (!head || !branch) throw new Error('Incomplete Git status')
    return { key, state: 'git', checkout: digest(path), branch, head, staged, unstaged, untracked, conflicts, signature: signature.digest('hex') }
  }
  catch { return { key, state: 'unchecked' } }
}

export function captureRepositories(members: Member[]) {
  return Promise.all(members.map(inspectMember))
}

export function compareRepositories(saved: RepositoryState[], current: RepositoryState[]) {
  const keys = new Set([...saved, ...current].map(row => row.key))
  return [...keys].map(key => {
    const before = saved.find(row => row.key === key)
    const now = current.find(row => row.key === key)
    const changes: string[] = []
    if (!before) changes.push('added member')
    if (!now) changes.push('removed member')
    if (before && before.state !== 'git') changes.push(`saved: ${before.state}`)
    if (now && now.state !== 'git') changes.push(`current: ${now.state}`)
    if (before?.state === 'git' && now?.state === 'git') {
      if (before.checkout !== now.checkout) changes.push('checkout')
      if (before.branch !== now.branch) changes.push('branch')
      if (before.head !== now.head) changes.push('HEAD')
      if (before.signature !== now.signature) changes.push('working tree or index')
    }
    return { key, before, now, changes }
  })
}
