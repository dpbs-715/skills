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
  excludeSkills: ['mock'],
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
- `link` compares the selection with the last private installation record. It
  retires recorded entries omitted from the new selection after applying the
  new rows. Review `status` first, particularly on pre-record installations.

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
  `agent-routing`, `project-workspaces`, and `skill-feedback` (managed sections).
  Used for Codex, Pi CLI, Pi Roam, Antigravity, and `~/.agents/skills`. The
  hosts receive those four through managed global instruction sections. Their
  generated bundles still exist and are read by path when needed.

## Skill Sources and Rendering

Sources live under `skills/`, `rules/`, and selected `vendor/`
paths. `pnpm skills link` first renders every configured `localSkillSources`
entry into the Git-ignored `generated/` directory, renders roles into
`generated/agents/`, and then applies `linkTargets`. Both link modes stage the
entire local batch, validate entry metadata, and keep backups through directory
replacement. A build failure leaves the prior generation intact. A replacement
failure restores replaced directories in reverse order; inspect the reported
backup path if restoration fails. This is not a single atomic switch across
hosts or protection from abrupt process termination. Never edit `generated/` by
hand; edit the source and re-run `pnpm skills link`.

- **Directory sources** (`kind: 'directory'`) are skill packages such as
  `skills/<name>/SKILL.md`. Rendering replaces `{{REPO_ROOT}}` with this
  checkout's absolute path throughout their Markdown files; scripts and binary
  assets are copied unchanged. Keep relative links inside the package. Use
  `[Rule](<{{REPO_ROOT}}/rules/example/RULES.md>)` for external files so paths
  with spaces work. Rules that load a skill at runtime should link to
  `../../generated/<name>/SKILL.md` from `rules/<area>/RULES.md`, not to the
  unexpanded source under `skills/`.
- **Document sources** (`kind: 'document'`) wrap a single document, such as a
  rule set under `rules/`. The private Obsidian vault is not a source. The source stays
  where it is; rendering writes `generated/<name>/SKILL.md` with the configured
  title, description, and instructions, and resolves the document's relative
  links to absolute paths in this checkout.
- The merged document's `source` supplies both the generated bundle and default
  full-text sections. To deliver a short section, set `entry` on that document
  to a Markdown path referencing `{{REPO_ROOT}}/generated/<name>/SKILL.md`.
  This is how routing, workspaces and feedback keep global instructions short.
  Local source overrides replace complete entries: keep `entry` to keep short
  delivery; omit it for the full document. A literal custom `markdown-section`
  target explicitly selects its own file. Default target keys follow overrides.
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
| `~/.pi/agent/AGENTS.md` | markdown-section | Pi CLI: same four sections; prefers the first existing nonempty file among `AGENTS.override.md`, `AGENTS.md`, `AGENTS.MD`, `CLAUDE.md`, `CLAUDE.MD`. |
| `~/.config/pi/AGENTS.md` | markdown-section | Pi Roam: same sections and file order as Pi CLI, but an empty file also takes precedence. |
| `~/.gemini/GEMINI.md` | markdown-section | Same four sections for Antigravity. |
| `~/.gemini/config/skills` | skill | `context`; Antigravity App, CLI, and IDE. Sets `createIfParentExists`. |
| `~/.gemini/config/agents` | agent | Antigravity role definitions. |
| `~/.gemini/config/config.json` | json-array | Offers opt-in desktop `read_file` grants for `skills/`, `agents/`, `rules/`, and `generated/` under the checkout. |
| `~/.codex/skills` | skill | `context` |
| `~/.pi/agent/skills` | skill | `context`; Pi CLI. |
| `~/.config/pi/skills` | skill | `context`; Pi Roam. Sets `createIfParentExists`. |
| `~/.kimi-code/skills` | skill | All `installableSkills`, including the shared rule skills. |
| `~/.config/opencode/skills` | skill | `normal` |
| `~/.config/opencode/rules` | rule | `alwaysOnInstructionSkills` as `<skill>.md` |
| `~/.config/opencode/opencode.json` | json-array | Ensures `instructions` includes `~/.config/opencode/rules/*.md`. |
| `~/.config/opencode/opencode.json` | json-object | Offers opt-in `permission.external_directory` grants for `~/.config/opencode/**` and the checkout's `skills/**`, `agents/**`, `rules/**`, `generated/**`, and `scripts/**` set to `allow`. |
| `~/.agents/skills` | skill | `context` |
| `~/.claude/agents` | agent | Claude Code role definitions. |
| `~/.kimi-code/agents` | agent | Kimi Code role definitions. |
| `~/.config/opencode/agents` | agent | OpenCode role definitions. |
| `~/.pi/agent/agents` | agent | Pi CLI extension role definitions, not used by Roam. |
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
- **json-object** rows preserve unrelated keys. Keys containing `{{REPO_ROOT}}`
  use `~/...` when the checkout is under the home directory.
- **agent** rows link rendered roles; see [Roles and teams](roles-and-teams.md).

### Permission changes are opt-in

Plain `link` installs instruction references but only reports missing or
conflicting permission entries. Access may be incomplete. Check all selected
hosts (including custom and legacy rows) before `pnpm skills link --permissions add`.
This adds missing grants only. `--permissions replace` also authorizes replacing
conflicting string permissions, including explicit denies. Neither option applies
to `--target`. The new defaults never set OpenCode's global `*`; old custom rows
may still include it. Check existing broad grants manually.

### When Destinations Are Created

- Skill directories are linked only when they already exist, unless the row
  sets `createIfParentExists: true`; then the directory is created only when its
  immediate parent exists. Pi Roam and Antigravity opt in: linking may create
  `~/.config/pi/skills` and `~/.gemini/config/skills`, but not their parents.
- Rule directories, agent directories, JSON config files, and managed Markdown
  files are created or updated only when their parent directory exists.
- Missing default skill directories are skipped. For example, deleting
  `~/.agents/skills` keeps `pnpm skills link` from recreating it.

## Why Claude and OpenCode Get Rules Instead of Skills

Claude Code loads `~/.claude/rules/*.md` into every session, whereas skills are
invoked only at the model's discretion. Skills in `alwaysOnInstructionSkills`
are therefore linked as rules and excluded from `~/.claude/skills`. OpenCode
receives the same split, plus the `instructions` glob in `opencode.json`.

Codex, Pi CLI, Pi Roam, and Antigravity receive the communication rules in full and short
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

### Pi Roam

Roam reads skills from the machine where the conversation works. Its
[prompt plugin](https://github.com/earendil-works/pi/blob/58ac65df2476a35430267a9d0c77fb9f9cb9a5a4/apps/roam/plugins/prompt/README.md)
follows symlinks, checks project skills before `~/.config/pi/skills` and
`~/.agents/skills`, and keeps the first match per name. It does not scan
`~/.pi/agent/skills`. Do not point the whole `skills/` directory at `generated/`:
that would also advertise role-only skills and duplicate the managed rules.

- Run `pnpm skills link` where `~/.config/pi` exists. With an explicit
  `linkTargets` selection, include `~/.config/pi/skills` and all four
  `~/.config/pi/AGENTS.md#<section>` keys, as for Pi CLI above. No `agents/`
  directory is needed: [roles](roles-and-teams.md) use the index and source files.
- Check the session's **Settings → Skills** (Home folder skills) and
  **AGENTS.md files** for paths and skipped entries. Type `@` in the composer
  to pick a skill; `/` selects prompt templates, not skills.
- A phone or browser connected to Roam needs no installation. **This device**
  is the machine running the Roam server. For an SSH or Radius machine, install
  this checkout and the needed tools under the working account there. Create
  `~/.config/pi` first if absent, then link on that machine. Do not copy
  `generated/`, local installation records, private notes or credentials.
- By default a remote conversation can receive **both** machines' global
  instructions, but its file and shell tools use the working machine. To avoid
  server-only absolute paths, use **Override here** under **AGENTS.md files**
  for the remote project, turn off **Home folder on this Pi's machine**, and
  keep **Home folder on the session's machine** and **Working folder and parents**
  on. This excludes all server-global file instructions for that project, not
  just this repository's sections. Leave the global setting alone.

## Unlinking

```bash
pnpm skills unlink
```

`link` privately records the resolved destinations in `local/installations/`
for the current checkout, HOME, and selection scope. Do not copy records to
another machine. Keep this directory private and trusted. Each change records
its intent before writing, then checks the result. If interrupted, inspect
`pnpm skills status`; after checking no writer is running, clear any stale
lock named by the command. The next link or unlink checks pending effects
against the actual host before proceeding. For interrupted JSON or Markdown
writes, both the entry and the staged file identity must match. A matching
user edit in a different file is not proof of installation. Directory aliases
resolve to the same physical destination. This is not a cross-host transaction.

`unlink` uses this history even after an exclusion, target removal or a switch
of preferred Markdown file. It removes unchanged links and managed blocks,
removes only array elements it added and restores the original value or absence
of each modified JSON key. It never restores entire host files. Edited values,
foreign links and changed blocks are retained and reported for review. A
changed link can block relinking its directory until reviewed.

Older links pointing into this checkout can still be recognized in selected
directories. Without records, matching JSON settings and Markdown blocks are
not proof of ownership. `status` also lists older section markers in the selected
instruction files and their alternative paths. Check historical OpenCode `*`
settings and any omitted custom destinations separately. There is no reliable
way to recover an unknown old permission.

### Adopting older sections

After checking `pnpm skills status` and verifying which checkout should manage
these files, use `pnpm skills link --adopt-matching-sections` once. This is a
normal link plus explicit permission to record selected, previously untracked
Markdown blocks **only when the entire marked block matches**. Adoption does
not rewrite the block. Subsequent links can update it and unlink can remove it.
Different blocks remain conflicts. Unselected sections and pre-existing JSON
values are never adopted. Do not combine adoption with `--target`.

## Explicit `--target`

```bash
pnpm skills link --target <path>
pnpm skills unlink --target <path>
```

`link --target` renders sources and roles, creates the directory if needed, and
links the full `installableSkills` list into it, without per-target filtering,
rule linking, agents, or configuration merges. It is not a complete
installation. Each explicit directory has a separate record; use the same path
for removal. Keep explicit directories distinct from configured directories to
avoid competing selections. `unlink --target` removes this repository's skill links and rule
links from that directory and leaves foreign links untouched.
