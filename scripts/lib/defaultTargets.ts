import type { LinkTarget, MarkdownSectionTarget } from './metaTypes.ts'

const sections = {
  'communication-rules': 'rules/communication/RULES.md',
  'agent-routing': 'rules/agent-routing/ENTRY.md',
  'project-workspaces': 'rules/project-workspaces/ENTRY.md',
  'skill-feedback': 'rules/skill-feedback/ENTRY.md',
}

const contextHosts: Pick<MarkdownSectionTarget, 'file' | 'preferExisting'>[] = [
  { file: '~/.codex/AGENTS.md', preferExisting: ['AGENTS.override.md'] },
  { file: '~/.pi/agent/AGENTS.md', preferExisting: ['AGENTS.override.md', 'AGENTS.md', 'AGENTS.MD', 'CLAUDE.md', 'CLAUDE.MD'] },
  { file: '~/.gemini/GEMINI.md' },
]

export function createLinkTargets(installable: readonly string[], alwaysOn: readonly string[]): readonly LinkTarget[] {
  const normal = installable.filter(name => !alwaysOn.includes(name))
  const context = installable.filter(name => !Object.hasOwn(sections, name))
  const hostSections = (hosts: typeof contextHosts) => Object.entries(sections).flatMap(([section, source]) =>
    hosts.map(host => ({ ...host, kind: 'markdown-section' as const, section, source })))
  return [
    ...hostSections(contextHosts.slice(0, 2)),
    ...hostSections(contextHosts.slice(2)),
    { dir: '~/.gemini/config/skills', kind: 'skill', include: context, createIfParentExists: true },
    { dir: '~/.gemini/config/agents', format: 'antigravity', kind: 'agent' },
    {
      file: '~/.gemini/config/config.json',
      kind: 'json-array',
      property: ['userSettings', 'globalPermissionGrants', 'allow'],
      include: ['skills', 'agents', 'rules', 'generated'].map(dir => `read_file({{REPO_ROOT}}/${dir})`),
    },
    { dir: '~/.codex/skills', kind: 'skill', include: context },
    { dir: '~/.pi/agent/skills', kind: 'skill', include: context },
    { dir: '~/.kimi-code/skills', kind: 'skill', include: installable },
    { dir: '~/.config/opencode/skills', kind: 'skill', include: normal },
    { dir: '~/.config/opencode/rules', kind: 'rule', include: alwaysOn },
    {
      file: '~/.config/opencode/opencode.json',
      kind: 'json-array',
      property: 'instructions',
      include: ['~/.config/opencode/rules/*.md'],
    },
    {
      entries: [
        { key: '*', value: 'ask' },
        { key: '~/.config/opencode/**', value: 'allow' },
        ...['skills', 'agents', 'rules', 'generated', 'scripts'].map(dir => ({ key: `{{REPO_ROOT}}/${dir}/**`, value: 'allow' })),
      ],
      file: '~/.config/opencode/opencode.json',
      kind: 'json-object',
      path: ['permission', 'external_directory'],
    },
    { dir: '~/.agents/skills', kind: 'skill', include: context },
    { dir: '~/.claude/agents', format: 'claude', kind: 'agent' },
    { dir: '~/.kimi-code/agents', format: 'kimi-code', kind: 'agent' },
    { dir: '~/.config/opencode/agents', format: 'opencode', kind: 'agent' },
    { dir: '~/.pi/agent/agents', format: 'pi', kind: 'agent' },
    { dir: '~/.claude/skills', kind: 'skill', include: normal },
    { dir: '~/.claude/rules', kind: 'rule', include: alwaysOn },
  ]
}
