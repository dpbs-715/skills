import type { DocumentSkillSource, LinkTarget, MarkdownSectionTarget } from './metaTypes.ts'

const sections = ['communication-rules', 'agent-routing', 'project-workspaces', 'skill-feedback']

const piInstructions = ['AGENTS.override.md', 'AGENTS.md', 'AGENTS.MD', 'CLAUDE.md', 'CLAUDE.MD']
const contextHosts: Pick<MarkdownSectionTarget, 'file' | 'preferExisting' | 'includeEmpty'>[] = [
  { file: '~/.codex/AGENTS.md', preferExisting: ['AGENTS.override.md'] },
  { file: '~/.pi/agent/AGENTS.md', preferExisting: piInstructions },
  { file: '~/.config/pi/AGENTS.md', preferExisting: piInstructions, includeEmpty: true },
  { file: '~/.gemini/GEMINI.md' },
]

export function createLinkTargets(installable: readonly string[], alwaysOn: readonly string[], documents: ReadonlyMap<string, DocumentSkillSource>): readonly LinkTarget[] {
  const normal = installable.filter(name => !alwaysOn.includes(name))
  const context = installable.filter(name => !sections.includes(name))
  const hostSections = (hosts: typeof contextHosts) => sections.flatMap(section => {
    const document = documents.get(section)
    if (!document && !installable.includes(section)) return []
    if (!document) throw new Error(`Managed section ${section} must be document-backed.`)
    return hosts.map(host => ({ ...host, kind: 'markdown-section' as const, section, source: document.entry ?? document.source }))
  })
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
    { dir: '~/.config/pi/skills', kind: 'skill', include: context, createIfParentExists: true },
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
