# Rendering and Linking

How `pnpm skills link` turns the sources in this checkout into installed skills,
rules, roles, and configuration entries for local agent tools, and how
`pnpm skills unlink` removes them.

## Configuration: `meta.template.ts` and `meta.ts`

`meta.template.ts` declares shared sources and always-on rules. It exports the
host layout builder from [defaultTargets.ts](../scripts/lib/defaultTargets.ts).
[configLoader.ts](../scripts/lib/configLoader.ts) reads the template and optional
Git-ignored `meta.ts`. [skillRegistry.ts](../scripts/lib/skillRegistry.ts) combines
them with the manifests and derives installation lists **before** building
host targets. The manifest reader has no configuration dependency. Commands use
the resolved exports from `scripts/lib/config.ts`.

`pnpm skills init` creates a minimal file only when missing. An existing complete
file is supported; preview `pnpm skills migrate` before converting it. See
[upgrade and recovery](upgrading-local-meta.md). Help and workspace discovery
do not require the catalog. Invalid overrides do not fall back to defaults.

Example `meta.ts` (only the specified destinations are selected):

```ts
import type { LocalMeta } from './scripts/lib/metaTypes.ts'

export default {
  excludeSkills: ['no-prose'],
  linkTargets: [
    '~/.pi/agent/AGENTS.md#communication-rules',
    '~/.pi/agent/AGENTS.md#agent-routing',
    '~/.pi/agent/AGENTS.md#project-workspaces',
    '~/.pi/agent/AGENTS.md#skill-feedback',
    '~/.pi/agent/skills',
    '~/.pi/agent/agents',
  ],
  addTargets: [{ from: '~/.kimi-code/skills', dir: '~/custom/skills', exclude: ['mock'] }],
} satisfies LocalMeta
```

Override semantics ([types](../scripts/lib/metaTypes.ts)):

- Omit a key to inherit. `localSkillSources` upserts complete entries by name;
  `vendors` upserts complete vendors by key. `excludeSources` drops named local
  sources and a `null` vendor removes that vendor. Do not remove sources still
  required by roles or always-on rules. `excludeSkills` instead keeps the bundle
  but excludes its name from global installation, including explicit `--target`.
- `alwaysOnInstructionSkills` replaces the default rule list. `linkTargets`
  replaces the default selection (`[]` selects nothing). `addTargets` appends,
  then `excludeTargets` removes matching keys or all rows for a file. Select a
  directory by its default `dir`; use `file#section` for Markdown and
  `file#dotted.property.path` for JSON. `from` inherits a skill/rule row, with
  optional `dir` and per-row `exclude`. Literal `LinkTarget` objects keep their
  explicit lists. Duplicate destinations or role-only global includes fail.
- Before retiring a destination, `unlink` with the old selection. Omitted rows
  are not visited. Back up files first; JSON settings are not automatically undone.

The resolved exports are:

| Export | Purpose |
| --- | --- |
| `localSkillSources` | Local directory or document sources rendered into `generated/<name>/`. |
| `vendors` | Upstream repositories under `vendor/` and the skills synced from them. See [Maintenance](maintenance.md#vendored-skills). |
| `agentOnlySkills` | Union of the role manifests' role-only lists, never installed globally. See [Roles and teams](roles-and-teams.md#role-only-skills). |
| `installableSkills` | Registered sources minus role-only names and explicit global exclusions. |
| `alwaysOnInstructionSkills` | Document-backed skills also delivered as always-on Markdown rules to Claude Code and OpenCode. |
| `linkTargets` | The per-destination table that `link` iterates. |

The host layout builder derives two filtered lists used by `linkTargets`:

- `normal`: `installableSkills` minus `alwaysOnInstructionSkills`.
  Used for Claude Code and OpenCode skill directories, which receive those
  rules through their rule directories instead.
- `context`: `installableSkills` minus `communication-rules`,
  `agent-routing`, `project-workspaces`, and `skill-feedback` (managed sections). Used for Codex, Pi, Antigravity, and `~/.agents/skills`,
  which receive those four through managed global instruction sections. Their
  generated bundles still exist and are read by path when needed.

## Skill Sources and Rendering

Sources live under `skills/`, `rules/`, `knowledge/`, and selected `vendor/`
paths. `pnpm skills link` first renders every configured `localSkillSources`
entry into the Git-ignored `generated/` directory, renders roles into
`generated/agents/`, and then applies `linkTargets`. Never edit `generated/` by
hand; edit the source and re-run `pnpm skills link`.

- **Directory sources** (`kind: 'directory'`) are skill packages such as
  `skills/<name>/SKILL.md`. Rendering replaces `{{REPO_ROOT}}` with this
  checkout's absolute path throughout their Markdown files; scripts and binary
  assets are copied unchanged. A directory skill that needs files outside its
  own folder can reference them through `{{REPO_ROOT}}`.
- **Document sources** (`kind: 'document'`) wrap a single document, such as a
  rule set under `rules/` or the private `knowledge/INDEX.md`. The source stays
  where it is; rendering writes `generated/<name>/SKILL.md` with the configured
  title, description, and instructions, and resolves the document's relative
  links to absolute paths in this checkout.
- Every skill in `alwaysOnInstructionSkills` must be a document source; linking
  fails otherwise.
- `pnpm skills validate` checks every regular bundled file for missing, stale,
  or retired output, including references and assets.

Because rendered files contain absolute paths, moving the checkout requires
re-running `pnpm skills link`.

## Link Targets

Each `linkTargets` row names a destination directory or file, a `kind`, and
what it receives. The shared defaults are:

| Destination | Kind | Receives |
| --- | --- | --- |
| `~/.codex/AGENTS.md` | markdown-section | Full communication rules plus short discovery, routing, and feedback entries; prefers an existing nonempty `AGENTS.override.md`. |
| `~/.pi/agent/AGENTS.md` | markdown-section | Same four sections; prefers the first existing nonempty file among `AGENTS.override.md`, `AGENTS.md`, `AGENTS.MD`, `CLAUDE.md`, `CLAUDE.MD`. |
| `~/.gemini/GEMINI.md` | markdown-section | Same four sections for Antigravity. |
| `~/.gemini/config/skills` | skill | `context`; Antigravity App, CLI, and IDE. Sets `createIfParentExists`. |
| `~/.gemini/config/agents` | agent | Antigravity role definitions. |
| `~/.gemini/config/config.json` | json-array | Adds desktop `read_file` grants for `skills/`, `agents/`, `rules/`, and `generated/` under the checkout. |
| `~/.codex/skills` | skill | `context` |
| `~/.pi/agent/skills` | skill | `context` |
| `~/.kimi-code/skills` | skill | All `installableSkills`, including the shared rule skills. |
| `~/.config/opencode/skills` | skill | `normal` |
| `~/.config/opencode/rules` | rule | `alwaysOnInstructionSkills` as `<skill>.md` |
| `~/.config/opencode/opencode.json` | json-array | Ensures `instructions` includes `~/.config/opencode/rules/*.md`. |
| `~/.config/opencode/opencode.json` | json-object | Sets entries under `permission.external_directory`: `'*': 'ask'`, `~/.config/opencode/**`, and the checkout's `skills/**`, `agents/**`, `rules/**`, `generated/**`, and `scripts/**` set to `allow`. |
| `~/.agents/skills` | skill | `context` |
| `~/.claude/agents` | agent | Claude Code role definitions. |
| `~/.kimi-code/agents` | agent | Kimi Code role definitions. |
| `~/.config/opencode/agents` | agent | OpenCode role definitions. |
| `~/.pi/agent/agents` | agent | Pi role definitions. |
| `~/.claude/skills` | skill | `normal` |
| `~/.claude/rules` | rule | `alwaysOnInstructionSkills` as `<skill>.md` |

Notes on the kinds:

- **skill** rows symlink `generated/<name>/` into the directory and prune stale
  links that point into this checkout.
- **rule** rows symlink `<skill>.md` to the rendered
  `generated/<skill>/SKILL.md`. With the defaults, Claude Code and OpenCode
  therefore receive `communication-rules.md`, `agent-routing.md`,
  `engineering-rules.md`, `problem-solving-rules.md`, `project-workspaces.md`,
  and `skill-feedback.md`.
- **markdown-section** rows write a managed section delimited by markers. The
  content comes from the source file (frontmatter removed, `{{REPO_ROOT}}`
  expanded). Re-linking replaces the section in place without duplicating it.
  Edit the entry sources (`rules/*/ENTRY.md`) and full rules in this checkout,
  not the managed sections.
- **json-array** rows add missing string values to an array and leave other
  values and keys untouched. `{{REPO_ROOT}}` expands to the absolute checkout
  path.
- **json-object** rows set each key to its configured value at a nested object
  path and preserve unrelated keys. A key that already exists with a different
  value is overwritten. In particular, the OpenCode row sets `'*': 'ask'` in the
  user's global `opencode.json`, replacing any existing `'*'` value there. Keys
  containing `{{REPO_ROOT}}` are written as `~/...` paths when the checkout is
  under the home directory.
- **agent** rows link rendered roles; see [Roles and teams](roles-and-teams.md).

### When Destinations Are Created

- Skill directories are linked only when they already exist, unless the row
  sets `createIfParentExists: true`; then the directory is created only when its
  immediate parent exists. The Antigravity skill row opts in, so linking may
  create `~/.gemini/config/skills` but never `~/.gemini/config` itself.
- Rule directories, agent directories, JSON config files, and managed Markdown
  files are created or updated only when their parent directory exists.
- Missing default skill directories are skipped. For example, deleting
  `~/.agents/skills` keeps `pnpm skills link` from recreating it.

## Why Claude and OpenCode Get Rules Instead of Skills

Claude Code loads `~/.claude/rules/*.md` into every session, whereas skills are
invoked only at the model's discretion. Skills in `alwaysOnInstructionSkills`
are therefore linked as rules and excluded from `~/.claude/skills`. OpenCode
receives the same split, plus the `instructions` glob in `opencode.json`.

Codex, Pi, and Antigravity receive the communication rules in full and short
managed entries for project discovery, role routing, and skill feedback; those
entries load the full generated skill by path when needed. The engineering and
problem-solving rules remain ordinary skills there. Kimi Code receives every
shared rule as a discoverable skill and has no always-on entry in this
configuration. `personal-knowledge` stays a skill everywhere because it is
task-triggered by design.

## Host Notes

- **Antigravity:** see [Antigravity compatibility](antigravity.md) for official
  paths, the native role format, legacy paths, and runtime verification. The App
  and IDE use their own global skill directory; do not assume they read
  `~/.agents/skills`. Gemini CLI-specific installation and role generation are
  not configured.
- **Codex:** Codex documents `~/.agents/skills` as the user-level skill location
  and supports symlinked skill folders. Two linked skills with the same `name`
  are not merged and can both appear in skill selectors, so link a skill into
  only one Codex-scanned user location when possible.
- **Foreign installations:** the linker preserves symlinks it does not own and
  leaves installation settings to the manager that owns them, such as CC Switch.

## Unlinking

```bash
pnpm skills unlink
```

`unlink` walks the same `linkTargets` and removes only what this repository
owns:

- skill, rule, and agent links that point into this checkout;
- managed Markdown sections (including any `preferExisting` alternatives),
  keeping the user's surrounding instructions and private workspace maps.

`unlink` does **not** remove json-array or json-object entries. The Antigravity
`read_file` grants, OpenCode's `instructions` glob, and OpenCode's
`permission.external_directory` entries stay in place. Remove them manually (or,
for the Antigravity grant, in the App's permission settings) if you no longer
want them.

## Explicit `--target`

```bash
pnpm skills link --target <path>
pnpm skills unlink --target <path>
```

`link --target` renders sources and roles, creates the directory if needed, and
links the full `installableSkills` list into it, without per-target filtering,
rule linking, agents, or configuration merges. It is not a complete
installation. `unlink --target` removes this repository's skill links and rule
links from that directory and leaves foreign links untouched.
