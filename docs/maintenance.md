# Maintenance

Day-to-day upkeep of this checkout: authoring conventions, vendored skills,
status and validation, private knowledge notes, and local skill feedback. For
how sources are installed into agent tools, see [Rendering and linking](linking.md).

## Authoring Conventions

- Hand-written repo-owned skills use the standard `SKILL.md` layout under
  `skills/<name>/`.
- Rule sets use `RULES.md` as the entry file and keep focused topic documents in
  `topics/`. Keep brief, broadly applicable decision checks and conditional
  routing in the entry; keep detailed task workflows and their outputs in
  skills. For example, the engineering entry starts with scope, routes to
  `build-what-is-needed`, and adds `before-you-build` only for uncertain product
  demand, value, or adoption.
- Rules delivered through global context (`agent-routing`,
  `project-workspaces`, `skill-feedback`) also have a short `ENTRY.md` that is
  written into managed instruction sections.
- Write maintained skill, rule and role instructions in English. Add a directory
  source with `directory('my-skill')` in `meta.template.ts`. Only add an
  `agentOnlySkills` entry to an owning manifest if the bundle is role-only.
  Run `pnpm skills link` and `pnpm skills validate`.

Communication preferences live in
[rules/communication/RULES.md](../rules/communication/RULES.md). Codex, Pi, and
Antigravity receive the full document in a managed global context section;
Claude Code and OpenCode receive it through their always-on rule directories;
Kimi Code keeps it as a discoverable skill without an always-on entry. Edit the
source and run `pnpm skills link` to refresh installed copies without replacing
surrounding user instructions.

## Auditing instructions

Use [skill-audit](../skills/skill-audit/SKILL.md) to review the maintained
catalog (`/skill-audit`) or a specific target and its dependencies
(`/skill-audit submit` or `/skill-audit engineering-rules`). The first response
is a read-only report. Reply with the item numbers to implement, for example
“Apply 1 and 3 only.” A proposal is not permission to change other items or
run a paid model comparison. See [Skill evaluations](skill-evaluations.md).

## Vendored Skills

1. Register the repository URL and package mappings under `vendors` in
   `meta.template.ts`. Use `skills('one', 'two')` for matching directory and
   output names or a `sourcePath: outputName` mapping. `skillsDir` defaults to
   `skills/`. Set it for other layouts such as `.well-known/agent-skills/`.
2. `pnpm skills init` initializes missing checkouts. For a new registration it
   runs `git submodule add` under `vendor/<name>`; review `.gitmodules` and the
   new gitlink. Existing checkouts and private overrides are left in place.
3. `pnpm skills sync` publishes the locked packages. `pnpm skills link` then
   renders local packages and roles and installs the selected links. No command
   in this installation sequence follows upstream branch tips for existing pins.

```bash
pnpm skills sync                                  # all configured sources
pnpm skills sync --vendor supabase-agent-skills    # one source, all its packages
pnpm skills check                                 # network: report available updates
pnpm skills update --vendor supabase-agent-skills  # network: upgrade only this source
# pnpm skills update                              # deliberate upgrade of all sources
pnpm skills validate
git diff --cached --submodule=short -- vendor/
```

The lock is the parent Git **index** entry (mode `160000`), including staged
changes. Inspect it with `git ls-files --stage -- vendor/<name>`. `sync` does
not fetch, merge, or stage. If necessary it detaches the checkout at the local
pin without moving the previous branch. Missing objects or unpublished commits
that would be left behind stop that source. Save local work before reconciling
pins, then use `git submodule update --init --checkout -- vendor/<name>` if the
pinned commit is not available locally. Do not use force.

`update` requires HEAD to match the pin. It fetches `origin`, resolves the
configured branch or default remote branch, and accepts only fast-forwards.
It prints the old and new SHA, publishes the packages and stages **only** the
changed gitlink. Review that change; nothing commits or pushes it. `sync` now
uses the new pin. To discard an unwanted upgrade, first inspect existing staged
work and deliberately restore the previous gitlink before re-syncing.

Both modes refuse tracked, untracked or ignored changes. In a sparse checkout,
include the complete selected packages and root attribution files. A clean Git
status alone does not establish that the sparse selection contains them.
`sync` and `validate` disable lazy Git fetches, including in partial clones.
A missing required file or invalid entry metadata stops publication before
replacing the last good bundles. Each vendor is processed independently.
A failed operation reports the cause, attempts to
restore any replaced bundles and previous checkout, continues with other
sources, and exits nonzero. Inspect any reported recovery directory. Successful
sources are not rolled back; fetch may have updated remote-tracking refs.
Use `--vendor` with the **vendor key**, not an output skill name. Unknown names
and malformed selectors fail rather than falling back to a full run.

`SYNC.md` records the source path, configured repository URL and Git SHA, with
no wall-clock timestamp. The validator accepts the older date line when the
provenance matches. Never edit `generated/` or upstream packages to resolve
validation errors.

The sync copies regular package files and any top-level `LICENSE` and `NOTICE`
files (including `.txt` and `.md` forms). Package-specific statements are
retained alongside conflicting upstream ones. Package symlinks and special files
are rejected instead of silently following them. For a skill at the repository root,
set `skillsDir` to `.`, map `.` to the skill name, and list its top-level
package entries in `rootSkillFiles`, including `SKILL.md`. Map sibling skills
by their repository-relative paths. The Vane sticker skill uses the package
entries listed in its upstream installer.

Impeccable uses the generated
`.agents/skills/impeccable` package from its upstream repository. Its launcher
fetches the pinned engine on first use.

### AskFlow CLI

The generated [AskFlow skill](../vendor/askflow/skills/askflow/SKILL.md) calls
`askflow` on PATH. Use Node.js 24 or newer and a separate
[AskFlow checkout](https://github.com/dpbs-715/AskFlow) for the CLI. Installing
dependencies inside `vendor/askflow` leaves ignored files that block sync.

From the separate checkout, install dependencies and link the executable into
a directory on PATH. This example assumes `~/.local/bin` is on PATH. Keep the
checkout in place while using the link.

```sh
pnpm install --frozen-lockfile
mkdir -p "$HOME/.local/bin"
ln -s "$PWD/apps/cli/src/main.ts" "$HOME/.local/bin/askflow"
askflow validate "$PWD/examples/purchase-review.json"
```

Local validation and preview work offline. For remote reviews, follow the
[AskFlow setup instructions](../vendor/askflow/README.md#skill-and-cli).

## Status, Validation, and Cleanup

- `pnpm skills status` shows the live view derived from the effective
  configuration: which skills are configured and why, whether each generated
  bundle exists in `generated/`, undeclared generated skill directories, and
  submodule checkout state. It also compares configured host entries and
  private [installation records](linking.md#unlinking) with actual files.
  `retired` means a recorded entry is no longer requested. `modified` and
  `untracked` do not authorize overwriting existing host content.
- `pnpm skills validate` is read-only. It checks sources, role registration and
  generated roles, teams, YAML metadata, local Markdown destinations, evaluation
  fixtures and repository-local absolute references. For vendored skills it
  checks HEAD against the gitlink, local changes, `SYNC.md`, attribution and all
  regular files including references, scripts and binary assets. Missing, stale
  and undeclared outputs are errors. An unresolved inline example such as a
  client-provided asset is a warning, not proof of a broken Markdown link.
  Errors exit nonzero; warnings alone do not. No network or repair is performed.
  See [Skill evaluations](skill-evaluations.md) for fixture vs. runtime checks.
- `pnpm skills cleanup` reports unused vendor submodules and undeclared
  generated skill directories; `--yes` removes them. Cleanup skips a vendor
  checkout with local changes (including ignored files), commits not reachable
  from known remote refs, a Git database inside the checkout, or state it cannot
  read. Tracked submodules are removed with non-force `git submodule deinit` and
  `git rm`, which keep the submodule's Git database for recovery. Skipped
  entries stay registered and produce a nonzero exit status. Remote refs are
  local evidence only; cleanup does not fetch or prove publication elsewhere.
- Code checks: `pnpm test`, `pnpm lint`, and `pnpm typecheck`.

## Knowledge Notes

Open `knowledge/` itself as the private Obsidian vault, not its former `notes/`
subdirectory. Only the placeholder is tracked. Installed skills contain
instructions, never the note list or note bodies. Linking does not require a
vault, and editing notes does not require linking. See [knowledge routing](../rules/knowledge/RULES.md).

```bash
pnpm skills note search "Git" --scope personal --category tools
pnpm skills note list --tag commands --read-only
pnpm skills note search "order" --project shop
pnpm skills note add personal/tools/git/常用命令 --alias Git --tag commands
pnpm skills note add context/projects/shop/features/orders --summary "Order workflow" --tag orders --source "web:OrderForm" --alias 订单
pnpm skills note reindex
```

- `personal/` uses English directories and primarily Chinese notes. Plain
  Markdown is fine. `note add` accepts a path without `.md`, `--title`,
  `--summary`, `--when-to-read`, and repeatable `--tag`, `--alias`, `--source`.
  Existing files are never replaced. Include the `commands` tag for shortcuts.
  Personal changes require user approval. Only `--scope life` reads `personal/life/`;
  it bypasses the shared cache and navigation. This is a retrieval policy,
  not filesystem encryption or an Obsidian access boundary.
- `context/projects/<workspace>/` uses workspace names and `repositories/<key>/`
  for member details. Use an agreed stable ID for standalone projects.
  `features/` describes cross-repository workflows. `context/infrastructure/`
  owns host, service and network knowledge. Use English and include a summary,
  tags, sources and relevant Chinese aliases. Verify scope against current evidence.
- Search requires every space-separated keyword. Titles and aliases rank above
  paths and tags, then summary and `when_to_read`, then body. `--project` selects
  one exact project. `--category` selects a directory directly below the scope.
  With `--project`, `--scope` or `--category`, `list` and `search` read only
  matching directories and bypass the shared cache and navigation. Without
  these filters, they refresh `local/knowledge/index.json` and navigation on
  demand. `--read-only` keeps changes in memory. No model or background service
  is used.
- `note reindex` rebuilds from UTF-8 Markdown. Hidden entries, symlinks, life
  notes and navigation files are skipped. The CLI maintains `首页.md`,
  `personal/INDEX.md`, `personal/常用命令导航.md` and project/infrastructure
  `INDEX.md` pages. Only content between `<!-- knowledge:begin -->` and
  `<!-- knowledge:end -->` is replaced. Pages without markers are left alone.
  Preserve custom links when moving notes. Recent items are personal only.
  If an add saved a note but refresh failed, fix the error and reindex instead
  of repeating the add. Do not remove `local/knowledge/index.lock` while active.

For legacy notes only, missing fields fall back to the existing index by path,
then the first paragraph and empty tags. Before moving notes or deleting an
old index, preview `pnpm skills note migrate`. Review its private output, then
use `pnpm skills note migrate --write` only when authorized. It backs up all
affected originals under `local/note-backups/` before filling absent fields.
Use UTF-8 Markdown and real directories under `knowledge/notes/`. Preview and
migration reject undecodable text instead of saving replacement characters.
Existing YAML properties, comments, and the note body remain in place.
Inspect that backup if interrupted; another preview lists remaining changes.
This legacy command only fills metadata, not a layout migration. Close Obsidian
before moving its `.obsidian/` and attachments to the vault root. Classify notes
into `personal/` or `context/`, keep private credentials outside both, update
links, verify coverage and run `pnpm skills note reindex`. Check existing private
host scripts and their relative imports before moving them. Do not delete
operational history or overwrite an existing destination.

## Manual handoffs

The [handoff skill](../skills/handoff/SKILL.md) shares English Markdown between
clients using the same private checkout. It never autosaves. `local/handoffs/`
is not part of the vault, Git or installed bundles. Workspace members use
`<workspace>/<task>.md`; standalone repositories use a readable name with an
identity hash. Separate clones do not collide. Worktrees share a task namespace
but the active checkout is checked again. Supply `--workspace <name>` if several
maps match. No map is created.

```sh
# Substitute the actual working directory of the project, not the skills CLI.
pnpm skills handoff list --cwd /path/to/project
pnpm skills handoff resume order-fix --cwd /path/to/project
pnpm skills handoff done order-fix --cwd /path/to/project
pnpm skills handoff list --all --cwd /path/to/project
```

The CLI reads a short JSON summary from stdin for `save`. See the skill for
fields and update protection. The agent supplies decisions, per-member progress,
checks and the next step. The helper adds read-only Git observations, not a
copy of the worktree. Its signature uses status and file metadata, not content
equality. Verify relevant files before acting. Both `resume` and `continue` are
read-only in the CLI; only the agent can continue work under the current request.
A completed task can be inspected with an explicit `resume <id>`.

Only a successful save or completion expires intact, completed handoffs in that
project **more than 30 days after completion**. There is no background job.
Active, paused, unreadable and changed completion records are retained. For an
explicit deletion use `handoff delete <id> --expected <revision> --yes` with
the revision from `list --all`. This removes one local record, never code, Git
refs or notes. Do not remove a `.write.lock` without checking for active writers.

## Skill Feedback

The [Skill Feedback rule](../rules/skill-feedback/RULES.md) tells agents when
and how to record a reproducible defect in a maintained skill, rule, or role,
which fields to include, what to leave out, and when to remove a report after a
verified fix. `pnpm skills link` installs its short entry in the global
instructions for Codex, Pi, and Antigravity and the full rule in Claude Code and
OpenCode rule directories; Kimi Code receives it as a discoverable skill.

Enable local collection once per trusted personal checkout:

```bash
pnpm skills feedback enable
pnpm skills feedback status
pnpm skills feedback report --input <private-json-file>
pnpm skills feedback disable
```

- `--input -` reads the JSON report from standard input.
- The checkout-local `local/skill-feedback/enabled` marker controls collection.
  `disable` stops collection without deleting existing reports; a report that
  has already passed its final opt-in check may still finish.
- Reports are Markdown files under the Git-ignored
  `local/skill-feedback/reports/`. A report must name an existing,
  checkout-local maintained source file. For the same component, source,
  operation, and failure, the command returns the existing report path instead
  of overwriting it.
- The command refuses symlinks along the storage path and creates new feedback
  directories and files with owner-only Unix permissions. Use a checkout whose
  files and directories you control: it does not audit access control lists or
  protect against another process moving or replacing directories during a
  write.
- Collection is local only. It does not contact GitHub, check upstream
  revisions, or create Issues.
