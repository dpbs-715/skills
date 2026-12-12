import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { listDirectories } from './utils.ts'

export interface AgentManifest {
  name: string
  description: string
  rules: string[]
  skills: string[]
  agentOnlySkills?: string[]
}

/** No config or renderer dependency: registration needs only the declarations. */
export async function readAgentManifests(root: string): Promise<AgentManifest[]> {
  const manifests: AgentManifest[] = []
  for (const name of await listDirectories(join(root, 'agents'))) {
    const path = `agents/${name}/agent.json`
    let manifest: AgentManifest
    try { manifest = JSON.parse(await readFile(join(root, path), 'utf8')) }
    catch (error) { throw new Error(`${path}: check the manifest file and JSON syntax: ${error}`, { cause: error }) }
    if (!manifest || manifest.name !== name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)
      || typeof manifest.description !== 'string' || !manifest.description.trim())
      throw new Error(`Invalid agent manifest: ${path}; check name and description.`)
    for (const key of Object.keys(manifest)) {
      if (!['name', 'description', 'rules', 'skills', 'agentOnlySkills'].includes(key))
        throw new Error(`${path}: unrecognized field ${key}; check the capability declarations.`)
    }
    for (const key of ['rules', 'skills', 'agentOnlySkills'] as const) {
      const entries = manifest[key]
      if (key === 'agentOnlySkills' && entries === undefined) continue
      if (!Array.isArray(entries) || entries.some(entry => typeof entry !== 'string' || !entry.trim()))
        throw new Error(`${path}: ${key} must contain non-empty strings.`)
      const duplicate = entries.find((entry, index) => entries.indexOf(entry) !== index)
      if (duplicate) throw new Error(`${path}: remove duplicate ${key} entry ${duplicate}.`)
    }
    manifests.push(manifest)
  }
  return manifests
}

export function roleSkillNames(manifests: AgentManifest[], registered: readonly string[]): string[] {
  const exclusive = new Map<string, string>()
  const shared = new Map<string, string>()
  const names = new Set(registered)
  for (const manifest of manifests) {
    const path = `agents/${manifest.name}/agent.json`
    for (const skill of manifest.skills) {
      if (!names.has(skill)) throw new Error(`Unknown skill ${skill} in ${path}; register its source or fix the name.`)
      shared.set(skill, path)
    }
    for (const skill of manifest.agentOnlySkills ?? []) {
      if (!names.has(skill)) throw new Error(`Unknown agent-only skill ${skill} in ${path}; register its source or fix the name.`)
      exclusive.set(skill, path)
    }
  }
  for (const [skill, path] of exclusive) {
    if (shared.has(skill)) throw new Error(`${skill} is both shared (${shared.get(skill)}) and role-only (${path}); choose one scope across all roles.`)
  }
  return [...exclusive.keys()]
}
