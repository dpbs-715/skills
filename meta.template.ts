// Shared sources and delivery policy. `pnpm skills init` creates a private override, not a copy.
import type { DirectorySkillSource, LocalSkillSource, VendorSkillMeta } from './scripts/lib/metaTypes.ts'

export { createLinkTargets } from './scripts/lib/defaultTargets.ts'

function directory(name: string): DirectorySkillSource {
  return { kind: 'directory', name, path: `skills/${name}` }
}

export const localSkillSources = [
  {
    description: 'Use for user-facing replies to explain conclusions, terminology, actions, and verification clearly while preserving necessary detail.',
    instructions: [],
    kind: 'document',
    name: 'communication-rules',
    shortDescription: 'clear communication',
    source: 'rules/communication/RULES.md',
    title: 'Communication Rules',
  },
  {
    description: 'Select repository roles and load their rules and specialist skills for product requirements, UI design, frontend or backend development, visual artwork, Three.js, or GSAP tasks, even when the user does not name a role. Delegate bounded specialist work when useful; handle small tasks directly.',
    instructions: ['Assess role needs before substantive work; load only the configuration relevant to the task.'],
    kind: 'document',
    name: 'agent-routing',
    entry: 'rules/agent-routing/ENTRY.md',
    shortDescription: 'automatic role selection',
    source: 'rules/agent-routing/RULES.md',
    title: 'Agent Routing',
  },
  directory('apifox'),
  directory('apifox-init'),
  directory('team-workflow'),
  directory('before-you-build'),
  directory('create-page-desc'),
  directory('create-issues'),
  directory('create-pr'),
  directory('cpush'),
  directory('commit'),
  directory('dcr'),
  directory('mock'),
  directory('no-prose'),
  directory('project-init'),
  {
    description: 'Discover related repositories before starting work and load their instructions and tool configuration when needed. Applies to every new session and working-directory change; initialization remains user-triggered through project-init.',
    instructions: ['Run the read-only discovery workflow before the first substantive task in a repository.'],
    kind: 'document',
    name: 'project-workspaces',
    entry: 'rules/project-workspaces/ENTRY.md',
    shortDescription: 'related project discovery',
    source: 'rules/project-workspaces/RULES.md',
    title: 'Project Workspaces',
  },
  {
    description: 'Use when defining requirements or scope, choosing an implementation, adding or changing API endpoints, controller inputs or database schemas, or writing, modifying, refactoring or reviewing code. Includes changes to existing workflows, state, retries, recovery and failure handling.',
    instructions: ['Load only the topic files that match the work. Prefer more specific project rules when they conflict with these personal rules.'],
    kind: 'document',
    name: 'engineering-rules',
    shortDescription: 'engineering rules',
    source: 'rules/engineering/RULES.md',
    title: 'Engineering Rules',
  },
  {
    description: 'Use to find reusable personal notes and prior decisions, including before troubleshooting a familiar error, working on a documented project, or reusing a past design. Also use when a confirmed correction may affect an existing note.',
    instructions: [
      'Check the index before acting on a relevant task. Match the error, project name, or situation against the note summaries, tags, and When to read lines. Open only matching notes and verify their scope in the body. If none apply, continue with the current investigation.',
      'When the user gives a clear, reusable correction or verification disproves an existing technical conclusion, find the existing note and update its current guidance, scope, and evidence. Keep summary, tags, and when_to_read in the note frontmatter current. Do not edit the generated note list by hand. Refresh the index and skill with pnpm skills note reindex and pnpm skills link.',
    ],
    kind: 'document',
    name: 'personal-knowledge',
    shortDescription: 'personal knowledge notes',
    source: 'knowledge/INDEX.md',
    title: 'Personal Knowledge',
  },
  {
    description: 'Use when investigating problems, failures, warnings, errors, conflicting signals, unclear claims, or deciding whether to suppress, work around, or verify a symptom.',
    instructions: ['Load only the topic files that match the work. Prefer more specific project rules when they conflict with these personal rules.'],
    kind: 'document',
    name: 'problem-solving-rules',
    shortDescription: 'problem-solving rules',
    source: 'rules/problem-solving/RULES.md',
    title: 'Problem Solving Rules',
  },
  directory('push'),
  directory('review-pr'),
  directory('server-ops'),
  {
    description: 'Record reproducible defects in maintained skills, rules, or roles during any task and remove matching private local reports after verifying a fix.',
    instructions: [],
    kind: 'document',
    name: 'skill-feedback',
    entry: 'rules/skill-feedback/ENTRY.md',
    source: 'rules/skill-feedback/RULES.md',
    title: 'Skill Feedback',
  },
  directory('submit'),
  directory('psql'),
  directory('psql-init'),
  directory('zentao-bug-list'),
  directory('zentao-fix-bug'),
  directory('zentao-init'),
] as const satisfies readonly LocalSkillSource[]

function skills(...names: string[]): Record<string, string> {
  if (new Set(names).size !== names.length) throw new Error(`Duplicate vendor skills: ${names.join(', ')}`)
  return Object.fromEntries(names.map(name => [name, name]))
}

export const vendors: Record<string, VendorSkillMeta> = {
  askflow: {
    source: 'https://github.com/dpbs-715/AskFlow.git',
    skills: skills('askflow'),
  },
  'typesafe-ai-skills': {
    source: 'https://github.com/typesafe-ai/skills.git',
    skills: skills('typesafe-ai'),
  },
  'gathered-scenes-zine-skill': {
    source: 'https://github.com/Zeejay0/gathered-scenes-zine-skill.git',
    skills: skills('scenes-gathered-zine-v1-3', 'scene-distillation-zine-v1-3'),
  },
  'vane-gpt-image-skills': {
    source: 'https://github.com/VaneAi888/vane-gpt-image-skills.git',
    skillsDir: '.',
    rootSkillFiles: ['SKILL.md', 'agents', 'references', 'scripts'],
    skills: {
      '.': 'vane-portrait-gif-stickers',
      'skills/vane-cinematic-poster': 'vane-cinematic-poster',
      'skills/vane-book-cinema': 'vane-book-cinema',
      'skills/wechat-red-packet-cover': 'wechat-red-packet-cover',
      'skills/vane-pet-new-year-portrait': 'vane-pet-new-year-portrait',
      'skills/vane-xhs-design': 'vane-xhs-design',
      'skills/versatile-cover-designer': 'versatile-cover-designer',
    },
  },
  'antfu-skills': {
    source: 'https://github.com/antfu/skills.git',
    skills: skills('vue'),
  },
  'vuejs-ai-skills': {
    source: 'https://github.com/vuejs-ai/skills.git',
    skills: skills('vue-best-practices'),
  },
  'supabase-agent-skills': {
    source: 'https://github.com/supabase/agent-skills.git',
    skills: skills('supabase-postgres-best-practices'),
  },
  'threejs-skills': {
    source: 'https://github.com/CloudAI-X/threejs-skills.git',
    skills: skills('threejs-fundamentals', 'threejs-interaction', 'threejs-animation'),
  },
  'gsap-skills': {
    source: 'https://github.com/greensock/gsap-skills.git',
    skills: skills('gsap-core', 'gsap-timeline', 'gsap-scrolltrigger', 'gsap-frameworks', 'gsap-react'),
  },
  impeccable: {
    source: 'https://github.com/pbakaus/impeccable.git',
    skillsDir: '.agents/skills',
    skills: skills('impeccable'),
  },
  'emilkowalski-skills': {
    source: 'https://github.com/emilkowalski/skills.git',
    skills: skills('prototype'),
  },
  'taste-skill': {
    source: 'https://github.com/Leonxlnx/taste-skill.git',
    skills: { 'taste-skill': 'design-taste-frontend' },
  },
}

type DocumentSkillName = Extract<(typeof localSkillSources)[number], { kind: 'document' }>['name']
export const alwaysOnInstructionSkills = [
  'communication-rules', 'agent-routing', 'engineering-rules', 'problem-solving-rules', 'project-workspaces', 'skill-feedback',
] as const satisfies readonly DocumentSkillName[]
