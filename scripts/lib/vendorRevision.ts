import { posix } from 'node:path'
import { isGitWorkTree, resolveRemoteComparisonRef, type RunGit } from './git.ts'
import type { VendorSkillMeta } from './metaTypes.ts'

/** A clean sparse checkout can still omit tracked package files. Never publish that subset. */
export async function checkPackageCheckout(path: string, vendor: VendorSkillMeta, git: RunGit) {
  const paths = Object.keys(vendor.skills).flatMap(name => {
    const source = posix.join(vendor.skillsDir ?? 'skills', name)
    return source === '.' ? vendor.rootSkillFiles ?? [] : [source]
  })
  const entries = await git(['-C', path, 'ls-files', '-t', '-z', '--', ...paths, ':(icase,top,glob)LICENSE*', ':(icase,top,glob)NOTICE*'])
  const skipped = entries.split('\0').find(entry => entry.startsWith('S '))
  if (skipped) throw new Error(`Sparse checkout omits ${path}/${skipped.slice(2)}; include the complete package and attribution files before syncing.`)
}

export async function inspectRevision(root: string, path: string, git: RunGit) {
  const entry = await git(['ls-files', '--stage', '--', path])
  const lock = /^160000 ([a-f0-9]{40,64}) 0\t/.exec(entry)?.[1]
  if (!lock) throw new Error(`Missing or conflicted gitlink for ${path}; inspect the index and run pnpm skills init.`)
  if (!await isGitWorkTree(root, path, git))
    throw new Error(`Uninitialized checkout: ${path}; run pnpm skills init.`)
  const head = await git(['-C', path, 'rev-parse', 'HEAD'])
  const changes = await git(['--no-optional-locks', '-C', path, 'status', '--porcelain', '--untracked-files=all', '--ignored', '--ignore-submodules=none'])
  return { lock, head, changes }
}

/** Never move a branch, silently discard local work, or interpret a divergent checkout as an upgrade. */
export async function prepareRevision(root: string, path: string, git: RunGit, mode: 'sync' | 'update') {
  const { lock, head, changes } = await inspectRevision(root, path, git)
  if (changes) throw new Error(`Local changes (including ignored files); save them before ${mode}: ${changes.split('\n')[0]}`)
  let target = lock
  if (mode === 'update') {
    if (head !== lock) throw new Error(`HEAD ${head} differs from locked ${lock}; reconcile the checkout before upgrading.`)
    await git(['-C', path, 'fetch', '--no-recurse-submodules', 'origin'])
    const ref = await resolveRemoteComparisonRef(path, git)
    if (!ref) throw new Error('Cannot resolve the origin branch; check .gitmodules and origin/HEAD.')
    target = await git(['-C', path, 'rev-parse', '--verify', `${ref}^{commit}`])
  }
  if (head === target) return { before: head, after: target }

  if (mode === 'sync') {
    // Switching the parent branch can legitimately move its pin backwards. Never hide local-only commits.
    const unpublished = await git(['-C', path, 'rev-list', '--max-count=1', head, `^${lock}`, '--not', '--remotes'])
    if (unpublished) throw new Error(`Local commit ${unpublished} is not in the lock or any remote ref; preserve and reconcile it before sync.`)
  }
  else {
    try { await git(['-C', path, 'merge-base', '--is-ancestor', head, target]) }
    catch (error) {
      throw new Error(`Refusing a non-fast-forward upgrade (${head} -> ${target}); check the configured branch and local commits. ${error}`, { cause: error })
    }
  }
  const branch = await git(['-C', path, 'branch', '--show-current'])
  await git(['-C', path, 'checkout', '--no-recurse-submodules', '--detach', target])
  return {
    before: head,
    after: target,
    save: mode === 'update' ? async () => { await git(['add', '--', path]) } : undefined,
    restore: async () => { await git(['-C', path, 'checkout', '--no-recurse-submodules', branch || head]) },
  }
}
