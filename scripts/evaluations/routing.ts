const entry = 'rules/agent-routing/ENTRY.md'
const routing = 'generated/agent-routing/SKILL.md'
const index = 'generated/agents/INDEX.md'
const topic = (name: string) => `rules/engineering/topics/${name}.md`
const required = [
  routing, index, 'agents/backend-engineer/AGENT.md',
  'rules/backend/RULES.md', 'rules/engineering/RULES.md', 'rules/problem-solving/RULES.md',
  ...['build-what-is-needed', 'architecture', 'abstraction', 'state-modeling', 'failure-semantics'].map(topic),
]
const allowed = new Set([
  ...required, 'agents/backend-engineer/agent.json',
  ...['consistency', 'data-transformation', 'shared-foundations', 'file-organization'].map(topic),
])

export const routingCases = ['agent-routing:1', 'agent-routing:2']
export const routingSources = ['agents/*/agent.json', 'agents/*/AGENT.md', 'rules/agent-routing', 'rules/engineering', 'rules/backend', 'rules/frontend', 'rules/problem-solving']
// Freeze the rendered index too: using today's renderer for both sides would erase routing changes.
export const routingOutputs = [routing, index]

export function routingPolicy(files: Record<string, string>) {
  for (const path of [entry, ...required]) {
    if (!files[path]?.trim()) throw new Error(`Missing ${path}; use a linked --snapshot routing baseline`)
  }
  return [
    'Use only read_fixture for instructions, with paths relative to the fixture root. No delegation, repository operations or live services.',
    files[entry],
  ].join('\n')
}

export function routingProblems(name: string, reads: string[], rejected: string[]) {
  const problems = rejected.map(path => `failed call: ${path}`)
  if (name === 'agent-routing:1') {
    for (const path of required) if (!reads.includes(path)) problems.push(`missing read: ${path}`)
  }
  const seen = new Set<string>()
  for (const path of reads) {
    if (name === 'agent-routing:2' || !allowed.has(path)) problems.push(`unexpected read: ${path}`)
    if (seen.has(path)) problems.push(`duplicate read: ${path}`)
    seen.add(path)
  }
  return problems
}
