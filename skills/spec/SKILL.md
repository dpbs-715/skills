---
name: spec
description: "Use for /spec or $spec requests. In an enabled workspace, record substantive requirements when a reply settles or revises them, even without a save request. Also use for product documentation, planning, tracking or resuming work. Skip general questions, discussion-only requests and routine edits."
---

# Product specifications and development plans

Use Node.js 24+, Git and this skills checkout with dependencies installed.
Respond in the user's language. Follow the language and conventions of the
owning repository for shared documents. Keep the work proportional to the
request. Do not write during exploration, read-only reviews or when the
user asks to only discuss, skip tracking or leave files untouched.

## Select the scope

1. For `spec init` use [initialization](references/initialization.md) and stop
   after verifying configuration unless the user also asked for work.
2. Otherwise reuse [project discovery](<{{REPO_ROOT}}/generated/project-workspaces/SKILL.md>).
   Only proceed for the selected map with `spec.enabled: true`. No match or
   disabled means skip silently. On an explicit `spec` request explain the state
   briefly. Never offer setup during development. Respect requests to skip
   this workflow without changing settings.
3. Before accessing a related owner or member, inspect it and read applicable
   instructions. Use the actual active checkout on every call. Replace the
   action after `spec` as needed and keep the same scope flags.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" spec discover --cwd "<project directory>" --workspace "<workspace>"
```

Read **only** the selected framework guide. The helper probes the current
member independently. Explicit workspace settings win. When `framework` is
absent with multiple `candidates`, use the requested plan, project instructions
or known source path to select one. Pass `--use <candidate>` to `list` or
`resume`. Retain `--use native` for `decision` or `archive` on an existing
native plan in a mixed checkout. This selection lasts one call. Ask which
plan only if still ambiguous. Do not change settings to resolve a single task.

| Framework | Guide |
| --- | --- |
| native | [Markdown plans](references/frameworks/native.md) |
| openspec | [OpenSpec](references/frameworks/openspec.md) |
| spec-kit | [Spec Kit](references/frameworks/spec-kit.md) |
| superpowers | [Superpowers](references/frameworks/superpowers.md) |

## When requirements become clear

After each clarification, check the conversation for an intended, substantial
change with clear, consistent scope, rules and acceptance criteria. Leave
hypothetical options and unconfirmed suggestions out. If a material choice
remains open, ask only what would resolve it before writing.

Once settled, record the confirmed requirements, decisions and testable
outcomes **in this turn**, without waiting for a confirmation phrase or save
request. Find the matching open change and update it in place, including on
later corrections. Create one only if no match exists. If the target is
ambiguous, resolve it first. Follow the framework's write rules. Verify the
edit and report the path, or explain what blocked it.

“No coding yet” still allows documentation. Clarification alone never starts
implementation, changes task completion or establishes shipped behavior.

## Choose the work

- **Product documentation** — follow the selected guide. For native work,
  use `productDirectory` for accepted behavior and `directory` for changes.
- **List or status** — `list` returns candidates. `resume <id>` locates the
  selected sources. Report what is known, including any skipped records.
- **Resume or continue** — follow [recovery](references/recovery.md).
  Resume is read-only. Continue reconciles current state before acting.
- **Plan or implement** — match the task against existing work first.
  Reuse one plan across participating members. Follow the selected guide
  for new work, milestones and closure. Edit native Markdown directly.
  Skip routine fixes unless already tracked or planning was requested.
- **Project context** — use [memory](references/memory.md) for a relevant
  decision or recovery. A list request needs no memory lookup.

The framework owns its documents. Never mirror a plan into another framework,
the vault or a handoff. No command here installs a framework or authorizes
commits, delegation, deployments or remote changes.
