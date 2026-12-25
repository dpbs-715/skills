import { keys, nonempty } from '../integrationContracts.ts'

const frameworks = ['native', 'openspec', 'spec-kit', 'superpowers'] as const
export type Framework = typeof frameworks[number]
type Storage = { type: 'local' } | { type: 'repository', directory?: string } | { type: 'workspace', owner: string, directory?: string }
export interface SpecConfig {
  enabled: boolean
  framework?: 'auto' | Framework
  storage?: Storage
}

export function frameworkName(value: unknown): Framework {
  const name = nonempty(value, 'Spec framework')
  const known = frameworks.find(item => item === name)
  if (!known) throw new Error(`Unknown Spec framework: ${name}`)
  return known
}

function storageConfig(value: unknown, projects: object): Storage {
  const { type, owner, directory } = keys(value, ['type', 'owner', 'directory'], 'Spec storage')
  if (type === 'local' && owner === undefined && directory === undefined) return { type }
  const path = directory === undefined ? undefined : nonempty(directory, 'Spec directory')
  const parts = path?.split('/') ?? []
  if (parts.at(-1) === '.spec') parts.pop()
  if (parts.some(part => !part || part.startsWith('.') || part.trim() !== part || /[\\:]/.test(part)))
    throw new Error('Spec directory must be a relative path. Only the final .spec directory may be hidden.')
  const location = path ? { directory: path } : {}
  if (type === 'repository' && owner === undefined) return { type, ...location }
  if (type === 'workspace' && typeof owner === 'string' && Object.hasOwn(projects, owner))
    return { type, owner, ...location }
  throw new Error('Use local, repository or workspace storage. Only workspace storage requires an existing project owner.')
}

export function validateSpec(value: unknown, projects: object): SpecConfig {
  const { enabled, framework, storage } = keys(value, ['enabled', 'framework', 'storage'], 'Spec configuration')
  if (typeof enabled !== 'boolean') throw new Error('spec.enabled must be true or false')
  const config: SpecConfig = { enabled }
  if (framework !== undefined) config.framework = framework === 'auto' ? framework : frameworkName(framework)
  if (storage !== undefined) config.storage = storageConfig(storage, projects)
  return config
}
