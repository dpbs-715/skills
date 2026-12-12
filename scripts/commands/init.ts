import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'

import { initConfig, vendors as defaultVendors } from '../lib/config.ts'
import {
  createGitRunner, getProjects, isGitTrackedPath, isGitWorkTree, type Project,
  restoreGitmodulesFromIndex, type RunGit, submoduleExists,
} from '../lib/git.ts'
import type { VendorSkillMeta } from '../lib/metaTypes.ts'
import { isDirectoryNonEmpty, repoRoot } from '../lib/utils.ts'

export interface InitResult {
  name: string
  path: string
  status: 'added' | 'exists' | 'initialized' | 'repaired' | 'failed'
  reason?: string
  type: Project['type']
}

interface InitOptions {
  root?: string
  runGit?: RunGit
  vendors?: Record<string, VendorSkillMeta>
}

async function initialize(root: string, project: Project, git: RunGit): Promise<InitResult['status']> {
  const { path, url } = project
  const registered = await submoduleExists(root, path)
  if (registered && await isGitTrackedPath(path, git)) {
    if (await isGitWorkTree(root, path, git)) return 'exists'
    await git(['submodule', 'update', '--init', '--checkout', '--', path])
    return 'initialized'
  }
  if (await isDirectoryNonEmpty(join(root, path)))
    throw new Error('Unregistered nonempty checkout; inspect it manually. No files replaced.')
  await mkdir(join(root, dirname(path)), { recursive: true })
  await git(['submodule', 'add', url, path])
  return registered ? 'repaired' : 'added'
}

export async function initSubmodules({
  root = repoRoot(), runGit = createGitRunner(root), vendors = defaultVendors,
}: InitOptions = {}): Promise<InitResult[]> {
  const results: InitResult[] = []
  await restoreGitmodulesFromIndex(root, runGit)
  for (const project of getProjects({ vendors })) {
    const { name, path, type } = project
    try {
      results.push({ name, path, type, status: await initialize(root, project, runGit) })
    }
    catch (error) {
      results.push({ name, path, type, status: 'failed', reason: error instanceof Error ? error.message : String(error) })
    }
  }
  return results
}

export async function run(): Promise<void> {
  console.log(`${await initConfig()}: meta.ts`)
  const results = await initSubmodules()
  if (!results.length) console.log('No submodules configured.')
  for (const result of results)
    console.log(`${result.status}: ${result.path}${result.reason ? `: ${result.reason}` : ''}`)
  if (results.some(result => result.status === 'failed')) process.exitCode = 1
}
