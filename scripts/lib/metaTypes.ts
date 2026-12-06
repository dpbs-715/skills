export interface DirectorySkillSource {
  kind: 'directory'
  name: string
  path: string
}

export interface DocumentSkillSource {
  description: string
  instructions: readonly string[]
  kind: 'document'
  name: string
  shortDescription?: string
  source: string
  title: string
}

export type LocalSkillSource = DirectorySkillSource | DocumentSkillSource

export interface VendorSkillMeta {
  source: string
  skillsDir?: string
  skills: Record<string, string>
  /** Top-level files and directories to copy for a skill at the repository root. */
  rootSkillFiles?: readonly string[]
}

export interface DirectoryLinkTarget {
  /** Create a missing skill directory only when its immediate parent exists. */
  createIfParentExists?: boolean
  dir: string
  kind: 'skill' | 'rule'
  include: readonly string[]
}

export type AgentFormat = 'claude' | 'kimi-code' | 'opencode' | 'pi' | 'antigravity'

export interface AgentLinkTarget {
  dir: string
  format: AgentFormat
  kind: 'agent'
}

export interface JsonArrayConfigTarget {
  file: string
  kind: 'json-array'
  property: string | readonly [string, ...string[]]
  include: readonly string[]
}

export interface JsonObjectEntry {
  key: string
  value: string
}

export interface JsonObjectConfigTarget {
  entries: readonly JsonObjectEntry[]
  file: string
  kind: 'json-object'
  path: readonly string[]
}

export interface MarkdownSectionTarget {
  file: string
  kind: 'markdown-section'
  preferExisting?: readonly string[]
  section: string
  source: string
}

export type LinkTarget = DirectoryLinkTarget | AgentLinkTarget | JsonArrayConfigTarget | JsonObjectConfigTarget | MarkdownSectionTarget
