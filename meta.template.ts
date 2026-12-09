// Shared defaults. Run `pnpm skills init` to create your Git-ignored meta.ts.
// Customize meta.ts for this machine; edit this template only to change shared defaults.
import type { LinkTarget, LocalSkillSource, VendorSkillMeta } from './scripts/lib/metaTypes.ts'

export const Skill = {
    AgentRouting: 'agent-routing',
    Apifox: 'apifox',
    ApifoxInit: 'apifox-init',
    TeamWorkflow: 'team-workflow',
    TypesafeAi: 'typesafe-ai',
    BeforeYouBuild: 'before-you-build',
    Impeccable: 'impeccable',
    DesignTasteFrontend: 'design-taste-frontend',
    Prototype: 'prototype',
    ScenesGatheredZine: 'scenes-gathered-zine-v1-3',
    SceneDistillationZine: 'scene-distillation-zine-v1-3',
    VanePortraitGifStickers: 'vane-portrait-gif-stickers',
    VaneCinematicPoster: 'vane-cinematic-poster',
    VaneBookCinema: 'vane-book-cinema',
    WechatRedPacketCover: 'wechat-red-packet-cover',
    VanePetNewYearPortrait: 'vane-pet-new-year-portrait',
    VaneXhsDesign: 'vane-xhs-design',
    VersatileCoverDesigner: 'versatile-cover-designer',
    ThreejsFundamentals: 'threejs-fundamentals',
    ThreejsInteraction: 'threejs-interaction',
    ThreejsAnimation: 'threejs-animation',
    GsapCore: 'gsap-core',
    GsapTimeline: 'gsap-timeline',
    GsapScrolltrigger: 'gsap-scrolltrigger',
    GsapFrameworks: 'gsap-frameworks',
    GsapReact: 'gsap-react',
    CreatePageDesc: 'create-page-desc',
    CreateIssues: 'create-issues',
    CreatePr: 'create-pr',
    Cpush: 'cpush',
    Commit: 'commit',
    Dcr: 'dcr',
    EngineeringRules: 'engineering-rules',
    CommunicationRules: 'communication-rules',
    Mock: 'mock',
    NoProse: 'no-prose',
    PersonalKnowledge: 'personal-knowledge',
    ProjectInit: 'project-init',
    ProjectWorkspaces: 'project-workspaces',
    ProblemSolvingRules: 'problem-solving-rules',
    SkillFeedback: 'skill-feedback',
    Psql: 'psql',
    PsqlInit: 'psql-init',
    Push: 'push',
    ReviewPr: 'review-pr',
    ServerOps: 'server-ops',
    Submit: 'submit',
    ZentaoBugList: 'zentao-bug-list',
    ZentaoFixBug: 'zentao-fix-bug',
    ZentaoInit: 'zentao-init',
} as const

export const localSkillSources = [
    {
        description: 'Use for user-facing replies to explain conclusions, terminology, actions, and verification clearly while preserving necessary detail.',
        instructions: [],
        kind: 'document',
        name: Skill.CommunicationRules,
        shortDescription: 'clear communication',
        source: 'rules/communication/RULES.md',
        title: 'Communication Rules',
    },
    {
        description: 'Select repository roles and load their rules and specialist skills for product requirements, UI design, frontend implementation, visual artwork, Three.js, or GSAP tasks, even when the user does not name a role. Delegate bounded specialist work when useful; handle small tasks directly.',
        instructions: ['Assess role needs before substantive work; load only the configuration relevant to the task.'],
        kind: 'document',
        name: Skill.AgentRouting,
        shortDescription: 'automatic role selection',
        source: 'rules/agent-routing/RULES.md',
        title: 'Agent Routing',
    },
    { kind: 'directory', name: Skill.Apifox, path: 'skills/apifox' },
    { kind: 'directory', name: Skill.ApifoxInit, path: 'skills/apifox-init' },
    { kind: 'directory', name: Skill.TeamWorkflow, path: 'skills/team-workflow' },
    { kind: 'directory', name: Skill.BeforeYouBuild, path: 'skills/before-you-build' },
    { kind: 'directory', name: Skill.CreatePageDesc, path: 'skills/create-page-desc' },
    { kind: 'directory', name: Skill.CreateIssues, path: 'skills/create-issues' },
    { kind: 'directory', name: Skill.CreatePr, path: 'skills/create-pr' },
    { kind: 'directory', name: Skill.Cpush, path: 'skills/cpush' },
    { kind: 'directory', name: Skill.Commit, path: 'skills/commit' },
    { kind: 'directory', name: Skill.Dcr, path: 'skills/dcr' },
    { kind: 'directory', name: Skill.Mock, path: 'skills/mock' },
    { kind: 'directory', name: Skill.NoProse, path: 'skills/no-prose' },
    { kind: 'directory', name: Skill.ProjectInit, path: 'skills/project-init' },
    {
        description: 'Discover related repositories before starting work and load their instructions and tool configuration when needed. Applies to every new session and working-directory change; initialization remains user-triggered through project-init.',
        instructions: ['Run the read-only discovery workflow before the first substantive task in a repository.'],
        kind: 'document',
        name: Skill.ProjectWorkspaces,
        shortDescription: 'related project discovery',
        source: 'rules/project-workspaces/RULES.md',
        title: 'Project Workspaces',
    },
    {
        description: 'Use when defining requirements or scope, choosing implementation approaches, adding, extending, or reviewing API endpoints and controller inputs, designing or changing database schemas, or writing, modifying, or reviewing code.',
        instructions: [
            'Load only the topic files that match the work. Prefer more specific project rules when they conflict with these personal rules.',
        ],
        kind: 'document',
        name: Skill.EngineeringRules,
        shortDescription: 'engineering rules',
        source: 'rules/engineering/RULES.md',
        title: 'Engineering Rules',
    },
    {
        description: 'Use to find reusable personal notes and prior decisions, including before troubleshooting a familiar error, working on a documented project, or reusing a past design. Also use when a confirmed correction may affect an existing note.',
        instructions: [
            'Check the index before acting on a relevant task. Match the error, project name, or situation against the note summaries, tags, and When to read lines. Open only matching notes and verify their scope in the body. If none apply, continue with the current investigation.',
            'When the user gives a clear, reusable correction or verification disproves an existing technical conclusion, find the existing note and update its current guidance, scope, and evidence. Update when_to_read if the applicable situation changes and correct the index summary if it still states the old conclusion. Refresh the index and skill with pnpm skills note reindex and pnpm skills link.',
        ],
        kind: 'document',
        name: Skill.PersonalKnowledge,
        shortDescription: 'personal knowledge notes',
        source: 'knowledge/INDEX.md',
        title: 'Personal Knowledge',
    },
    {
        description: 'Use when investigating problems, failures, warnings, errors, conflicting signals, unclear claims, or deciding whether to suppress, work around, or verify a symptom.',
        instructions: [
            'Load only the topic files that match the work. Prefer more specific project rules when they conflict with these personal rules.',
        ],
        kind: 'document',
        name: Skill.ProblemSolvingRules,
        shortDescription: 'problem-solving rules',
        source: 'rules/problem-solving/RULES.md',
        title: 'Problem Solving Rules',
    },
    { kind: 'directory', name: Skill.Push, path: 'skills/push' },
    { kind: 'directory', name: Skill.ReviewPr, path: 'skills/review-pr' },
    { kind: 'directory', name: Skill.ServerOps, path: 'skills/server-ops' },
    {
        description: 'Record reproducible defects in maintained skills, rules, or roles during any task and remove matching private local reports after verifying a fix.',
        instructions: [],
        kind: 'document',
        name: Skill.SkillFeedback,
        source: 'rules/skill-feedback/RULES.md',
        title: 'Skill Feedback',
    },
    { kind: 'directory', name: Skill.Submit, path: 'skills/submit' },
    { kind: 'directory', name: Skill.Psql, path: 'skills/psql' },
    { kind: 'directory', name: Skill.PsqlInit, path: 'skills/psql-init' },
    { kind: 'directory', name: Skill.ZentaoBugList, path: 'skills/zentao-bug-list' },
    { kind: 'directory', name: Skill.ZentaoFixBug, path: 'skills/zentao-fix-bug' },
    { kind: 'directory', name: Skill.ZentaoInit, path: 'skills/zentao-init' },
] as const satisfies readonly LocalSkillSource[]

export const vendors: Record<string, VendorSkillMeta> = {
    'typesafe-ai-skills': {
        source: 'https://github.com/typesafe-ai/skills.git',
        skills: {
            'typesafe-ai': Skill.TypesafeAi,
        },
    },
    'gathered-scenes-zine-skill': {
        source: 'https://github.com/Zeejay0/gathered-scenes-zine-skill.git',
        skills: {
            'scenes-gathered-zine-v1-3': Skill.ScenesGatheredZine,
            'scene-distillation-zine-v1-3': Skill.SceneDistillationZine,
        },
    },
    'vane-gpt-image-skills': {
        source: 'https://github.com/VaneAi888/vane-gpt-image-skills.git',
        skillsDir: '.',
        rootSkillFiles: ['SKILL.md', 'agents', 'references', 'scripts'],
        skills: {
            '.': Skill.VanePortraitGifStickers,
            'skills/vane-cinematic-poster': Skill.VaneCinematicPoster,
            'skills/vane-book-cinema': Skill.VaneBookCinema,
            'skills/wechat-red-packet-cover': Skill.WechatRedPacketCover,
            'skills/vane-pet-new-year-portrait': Skill.VanePetNewYearPortrait,
            'skills/vane-xhs-design': Skill.VaneXhsDesign,
            'skills/versatile-cover-designer': Skill.VersatileCoverDesigner,
        },
    },
    'threejs-skills': {
        source: 'https://github.com/CloudAI-X/threejs-skills.git',
        skills: {
            'threejs-fundamentals': Skill.ThreejsFundamentals,
            'threejs-interaction': Skill.ThreejsInteraction,
            'threejs-animation': Skill.ThreejsAnimation,
        },
    },
    'gsap-skills': {
        source: 'https://github.com/greensock/gsap-skills.git',
        skills: {
            'gsap-core': Skill.GsapCore,
            'gsap-timeline': Skill.GsapTimeline,
            'gsap-scrolltrigger': Skill.GsapScrolltrigger,
            'gsap-frameworks': Skill.GsapFrameworks,
            'gsap-react': Skill.GsapReact,
        },
    },
    'impeccable': {
        source: 'https://github.com/pbakaus/impeccable.git',
        skillsDir: '.agents/skills',
        skills: {
            'impeccable': Skill.Impeccable,
        },
    },
    'emilkowalski-skills': {
        source: 'https://github.com/emilkowalski/skills.git',
        skills: {
            'prototype': Skill.Prototype,
        },
    },
    'taste-skill': {
        source: 'https://github.com/Leonxlnx/taste-skill.git',
        skills: {
            'taste-skill': Skill.DesignTasteFrontend,
        },
    },
}

const vendoredSkillNames = Object.values(vendors).flatMap(vendor => Object.values(vendor.skills))

export const agentOnlySkills = [
    Skill.BeforeYouBuild,
    Skill.Impeccable,
    Skill.DesignTasteFrontend,
    Skill.Prototype,
    Skill.ScenesGatheredZine,
    Skill.SceneDistillationZine,
    Skill.VanePortraitGifStickers,
    Skill.VaneCinematicPoster,
    Skill.VaneBookCinema,
    Skill.WechatRedPacketCover,
    Skill.VanePetNewYearPortrait,
    Skill.VaneXhsDesign,
    Skill.VersatileCoverDesigner,
    Skill.ThreejsFundamentals,
    Skill.ThreejsInteraction,
    Skill.ThreejsAnimation,
    Skill.GsapCore,
    Skill.GsapTimeline,
    Skill.GsapScrolltrigger,
    Skill.GsapFrameworks,
    Skill.GsapReact,
] as const
const agentOnlySkillSet = new Set<string>(agentOnlySkills)

export const installableSkills = [
    ...localSkillSources.map(source => source.name).filter(name => !agentOnlySkillSet.has(name)),
    ...vendoredSkillNames.filter(name => !agentOnlySkillSet.has(name)),
]

type DocumentSkillName = Extract<(typeof localSkillSources)[number], { kind: 'document' }>['name']

export const alwaysOnInstructionSkills = [
    Skill.CommunicationRules,
    Skill.AgentRouting,
    Skill.EngineeringRules,
    Skill.ProblemSolvingRules,
    Skill.ProjectWorkspaces,
    Skill.SkillFeedback,
] as const satisfies readonly DocumentSkillName[]

const alwaysOnInstructionSet = new Set<string>(alwaysOnInstructionSkills)
const normalSkillNames = installableSkills.filter(name => !alwaysOnInstructionSet.has(name))

// These rules are delivered through global context; retain their generated bundles
// for direct reads without advertising duplicate skills on context-based hosts.
const contextRuleSkills = new Set<string>([
    Skill.AgentRouting,
    Skill.ProjectWorkspaces,
    Skill.CommunicationRules,
    Skill.SkillFeedback,
])
const contextHostSkills = installableSkills.filter(name => !contextRuleSkills.has(name))

export const linkTargets: readonly LinkTarget[] = [
    {
        file: '~/.codex/AGENTS.md',
        preferExisting: ['AGENTS.override.md'],
        kind: 'markdown-section',
        section: 'communication-rules',
        source: 'rules/communication/RULES.md',
    },
    {
        file: '~/.pi/agent/AGENTS.md',
        preferExisting: ['AGENTS.override.md', 'AGENTS.md', 'AGENTS.MD', 'CLAUDE.md', 'CLAUDE.MD'],
        kind: 'markdown-section',
        section: 'communication-rules',
        source: 'rules/communication/RULES.md',
    },
    {
        file: '~/.codex/AGENTS.md',
        preferExisting: ['AGENTS.override.md'],
        kind: 'markdown-section',
        section: 'agent-routing',
        source: 'rules/agent-routing/ENTRY.md',
    },
    {
        file: '~/.pi/agent/AGENTS.md',
        preferExisting: ['AGENTS.override.md', 'AGENTS.md', 'AGENTS.MD', 'CLAUDE.md', 'CLAUDE.MD'],
        kind: 'markdown-section',
        section: 'agent-routing',
        source: 'rules/agent-routing/ENTRY.md',
    },
    {
        file: '~/.codex/AGENTS.md',
        preferExisting: ['AGENTS.override.md'],
        kind: 'markdown-section',
        section: 'project-workspaces',
        source: 'rules/project-workspaces/ENTRY.md',
    },
    {
        file: '~/.pi/agent/AGENTS.md',
        preferExisting: ['AGENTS.override.md', 'AGENTS.md', 'AGENTS.MD', 'CLAUDE.md', 'CLAUDE.MD'],
        kind: 'markdown-section',
        section: 'project-workspaces',
        source: 'rules/project-workspaces/ENTRY.md',
    },
    {
        file: '~/.codex/AGENTS.md',
        preferExisting: ['AGENTS.override.md'],
        kind: 'markdown-section',
        section: 'skill-feedback',
        source: 'rules/skill-feedback/ENTRY.md',
    },
    {
        file: '~/.pi/agent/AGENTS.md',
        preferExisting: ['AGENTS.override.md', 'AGENTS.md', 'AGENTS.MD', 'CLAUDE.md', 'CLAUDE.MD'],
        kind: 'markdown-section',
        section: 'skill-feedback',
        source: 'rules/skill-feedback/ENTRY.md',
    },
    // Antigravity global instructions; preserve any surrounding user content.
    {
        file: '~/.gemini/GEMINI.md',
        kind: 'markdown-section',
        section: 'communication-rules',
        source: 'rules/communication/RULES.md',
    },
    {
        file: '~/.gemini/GEMINI.md',
        kind: 'markdown-section',
        section: 'agent-routing',
        source: 'rules/agent-routing/ENTRY.md',
    },
    {
        file: '~/.gemini/GEMINI.md',
        kind: 'markdown-section',
        section: 'project-workspaces',
        source: 'rules/project-workspaces/ENTRY.md',
    },
    {
        file: '~/.gemini/GEMINI.md',
        kind: 'markdown-section',
        section: 'skill-feedback',
        source: 'rules/skill-feedback/ENTRY.md',
    },
    {
        createIfParentExists: true,
        dir: '~/.gemini/config/skills',
        kind: 'skill',
        include: contextHostSkills,
    },
    { dir: '~/.gemini/config/agents', format: 'antigravity', kind: 'agent' },
    {
        file: '~/.gemini/config/config.json',
        kind: 'json-array',
        property: ['userSettings', 'globalPermissionGrants', 'allow'],
        include: [
            'read_file({{REPO_ROOT}}/skills)',
            'read_file({{REPO_ROOT}}/agents)',
            'read_file({{REPO_ROOT}}/rules)',
            'read_file({{REPO_ROOT}}/generated)',
        ],
    },
    { dir: '~/.codex/skills', kind: 'skill', include: contextHostSkills },
    { dir: '~/.pi/agent/skills', kind: 'skill', include: contextHostSkills },
    { dir: '~/.kimi-code/skills', kind: 'skill', include: installableSkills },
    {
        dir: '~/.config/opencode/skills',
        kind: 'skill',
        include: normalSkillNames,
    },
    { dir: '~/.config/opencode/rules', kind: 'rule', include: alwaysOnInstructionSkills },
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
            { key: '{{REPO_ROOT}}/skills/**', value: 'allow' },
            { key: '{{REPO_ROOT}}/agents/**', value: 'allow' },
            { key: '{{REPO_ROOT}}/rules/**', value: 'allow' },
            { key: '{{REPO_ROOT}}/generated/**', value: 'allow' },
            { key: '{{REPO_ROOT}}/scripts/**', value: 'allow' },
        ],
        file: '~/.config/opencode/opencode.json',
        kind: 'json-object',
        path: ['permission', 'external_directory'],
    },
    { dir: '~/.agents/skills', kind: 'skill', include: contextHostSkills },
    { dir: '~/.claude/agents', format: 'claude', kind: 'agent' },
    { dir: '~/.kimi-code/agents', format: 'kimi-code', kind: 'agent' },
    { dir: '~/.config/opencode/agents', format: 'opencode', kind: 'agent' },
    { dir: '~/.pi/agent/agents', format: 'pi', kind: 'agent' },
    {
        dir: '~/.claude/skills',
        kind: 'skill',
        include: normalSkillNames,
    },
    { dir: '~/.claude/rules', kind: 'rule', include: alwaysOnInstructionSkills },
]
