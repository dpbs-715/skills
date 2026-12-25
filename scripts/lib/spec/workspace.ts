import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { privateDirectory } from '../privateFiles.ts'
import { discoverWorkspaceEntries, saveWorkspace } from '../projectWorkspaces.ts'
import { assertOwnedDirectory, repoRoot } from '../utils.ts'

export type Workspace = Awaited<ReturnType<typeof discoverWorkspaceEntries>>['workspaces'][number]
export type Scope = { root: string, entry: Workspace, member: string, checkout: string }

export async function selectWorkspace(cwd: string, workspace?: string, root = repoRoot()): Promise<Scope | undefined> {
  const { current, workspaces, issues } = await discoverWorkspaceEntries(cwd, root)
  if (issues.length) throw new Error(`Check project discover for invalid workspace maps: ${issues.map(issue => issue.file).join(', ')}`)
  if (!workspace && !workspaces.length) return
  const entry = workspace ? workspaces.find(item => item.name === workspace) : workspaces.length === 1 ? workspaces[0] : undefined
  if (!entry) throw new Error(`Select a matching --workspace: ${workspaces.map(item => item.name).join(', ') || 'none'}`)
  const members = entry.projects.filter(project => project.current)
  if (members.length !== 1) throw new Error('Ambiguous current workspace member')
  // Only Git discovery promotes subdirectories to their root. Unversioned members use their registered root.
  const member = members[0].key
  return { root, entry, member, checkout: current.commonDirectory ? current.root : entry.workspace.projects[member].path }
}

export async function configureSpec({ entry, root }: Scope, options: {
  disable?: boolean, framework?: string, storage?: string, owner?: string, directory?: string
}) {
  const previous = entry.workspace.spec
  const storage = options.storage ? { type: options.storage, owner: options.owner, directory: options.directory } : previous?.storage
  const spec = { enabled: !options.disable, framework: options.framework ?? previous?.framework, storage }
  const saved = await saveWorkspace({ ...entry.workspace, spec }, {
    root, replace: true, expected: JSON.stringify(entry.workspace),
  })
  return { workspace: entry.name, file: saved.file, spec: saved.workspace.spec }
}

export function nativeStorage({ root, member, entry, checkout }: Scope) {
  const storage = entry.workspace.spec?.storage ?? { type: 'repository' }
  if (storage.type === 'local') return { root, parts: ['local', 'spec', entry.name] }
  const owner = storage.type === 'workspace' ? storage.owner : member
  const project = entry.projects.find(project => project.key === owner)
  if (!project?.available) throw new Error(`Spec document owner is unavailable: ${owner}`)
  const parts = (storage.directory ?? 'docs/.spec').split('/')
  return { root: owner === member ? checkout : project.path, parts, owner }
}

export async function nativeDirectories(scope: Scope, create = false) {
  const { root, parts } = nativeStorage(scope)
  const hidden = parts.at(-1) === '.spec'
  const base = await privateDirectory(root, hidden ? parts.slice(0, -1) : parts, create)
  const productDirectory = join(base, 'product')
  await assertOwnedDirectory(productDirectory)
  if (!hidden) return { directory: base, productDirectory }

  // Only the workflow directory may be hidden. Keep the shared path guard strict.
  const directory = join(base, '.spec')
  await assertOwnedDirectory(directory)
  if (create) await mkdir(directory, { recursive: true, mode: 0o700 })
  return { directory, productDirectory }
}
