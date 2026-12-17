# Roles and Teams

## Role Sources

Each role lives in `agents/<name>/`:

- `agent.json` declares the matching `name`, selection criteria and exclusions
  in `description`, applicable `rules/` Markdown paths, shared `skills`, and
  optional `agentOnlySkills`.
- `AGENT.md` owns the mission, collaboration boundaries, skill selection and
  handoff. Put durable constraints in `rules/<area>/RULES.md` and concrete
  task procedures in `SKILL.md`. Do not repeat rules in the role body.

Skills remain shared packages; a role lists the ones it normally uses. The list
is not a security boundary on tools that expose every installed skill to agents.
The lead agent handles repository workflow operations such as commits, pushes,
and pull requests.

The [frontend engineer](../agents/frontend-engineer/AGENT.md) follows the
[frontend rules](../rules/frontend/RULES.md) for reuse, submission guards,
loading, confirmation, recovery and flow verification. Vue component API work
can use `vue`; component typing and review can use `vue-best-practices`.
A GSAP request goes to the motion engineer, who selects the relevant timeline,
scroll or framework guidance. Routine copy-only edits need neither role.

The [backend engineer](../agents/backend-engineer/AGENT.md) follows the
[backend rules](../rules/backend/RULES.md) alongside the shared engineering and
problem-solving rules. It uses `dcr` for diff reviews and the role-only
`supabase-postgres-best-practices` for PostgreSQL design and diagnostics.
Reading that guidance requires no database connection. The `apifox` and `psql`
skills retain their own triggers and project access requirements.

Keep role selection criteria and useful exclusions in `agent.json`'s
`description`; automatic routing reads them from the generated index.

## Role-Only Skills

Register a source once under `localSkillSources` or `vendors` in
`meta.template.ts`. A skill is globally eligible by default. To restrict its
discovery, list the name in `agentOnlySkills` on each owning role. The registry
takes the union across manifests; sharing one role-only skill among several
roles is supported. Do not also put the name in `skills`, even in another role.
Unknown names, duplicate list entries, mixed scopes and invalid rule paths fail
validation. Removing the last role-only declaration makes a registered source
globally eligible again; review that change before linking. This is discovery
scoping, not filesystem access control.

To add a role, create its two files, reference the existing rules and sources,
run `pnpm skills sync --vendor <name>` for any newly enabled vendor, then run
`pnpm skills link` and `pnpm skills validate`. There is no separate role catalog.

In the defaults, `before-you-build` belongs to `product-manager`, and `vue` and
`vue-best-practices` belong to `frontend-engineer`. The selected visual
design, zine, Three.js, and GSAP skills belong to the matching
specialist roles. A rule may also route the lead agent to a role-only skill by
path: the engineering rules do this for `before-you-build` when product demand,
value, or adoption is uncertain, without requiring delegation.

## Rendering and Installation

`pnpm skills link` renders each role to `generated/agents/<tool>/<name>.md` and
links it into the native agent directory of each configured host. Edit
`agents/`, never the generated files. Role rendering rebuilds its owned
`generated/agents/` tree, removing output for retired host formats.
`pnpm skills unlink` removes only links owned by this repository.

| Tool | Agent destination | Notes |
| --- | --- | --- |
| Claude Code | `~/.claude/agents` | Omits the native `skills` field to avoid unconditional preloading. |
| Kimi Code | `~/.kimi-code/agents` | Uses the shared Markdown agent definition. |
| OpenCode | `~/.config/opencode/agents` | Rendered with `mode: subagent`. |
| Pi | `~/.pi/agent/agents` | Requires a Pi subagent extension that reads this directory; Pi does not activate roles from files alone. |
| Antigravity | `~/.gemini/config/agents` | Rendered with `subagent: true` and `mainAgent: false`; the body lists explicit paths to role skills instead of assuming Claude-style preloading. No model, tool allowlist, or execution-policy override is installed. See [Antigravity compatibility](antigravity.md#native-role-format). |

Every format includes paths to rule entries and on-demand skill bundles. The
body instructs the agent to reuse loaded entries, follow only relevant topics
and respect explicit-request restrictions. For example, PostgreSQL plan review
can read the best-practices package without running `psql`; ordinary backend
tasks do not request `psql` or Apifox. Codex uses the index and role sources,
not native role files. The tests verify files and links, not model decisions.

## Role Index and Routing

The same `link` run generates the Git-ignored `generated/agents/INDEX.md` from
the role manifests. Each row gives the description, role instructions path,
rule paths and on-demand skill names. For direct use, read the matching
`AGENT.md` and rule entries together, then the matching topic bodies and
triggered skills. No additional `agent.json` read is needed. The index does
not replace the instructions themselves. Re-run `pnpm skills link` when roles
change; `pnpm skills validate` reports a stale or missing index.

The [agent-routing rules](../rules/agent-routing/RULES.md) decide when a task
needs a role, how to load it, and when to delegate. Role selection remains a
model judgment, not a deterministic keyword dispatcher, and the deduplication
of already loaded configuration is a model instruction rather than a
programmatic recursion lock.

Codex, Pi, and Antigravity receive the short `rules/agent-routing/ENTRY.md` in
a managed section of their global instruction file. It points directly to both
the full routing skill and the role index so they can be read together. Claude
Code and OpenCode receive the full
rules through their always-loaded rule directories. Kimi Code receives them as a
discoverable skill without an always-loaded routing entry. On hosts without
native role selection, delegation uses the available subagent tools with
explicit role configuration paths. See [Rendering and linking](linking.md).

## Teams

The [team-workflow skill](../skills/team-workflow/SKILL.md) forms an ad hoc team
for user-requested collaboration or for delegation requested by the routing
rules. Direct use of a role does not require it. It binds each subagent to an
installed role or passes the role's instructions, rules, and skill paths to a
generic subagent, checks prerequisite outputs before dependent work, verifies
the combined result, and reports each subagent's role, work, deliverables,
checks, and status.

### Team Templates

There are currently no saved team templates; see [teams/README.md](../teams/README.md).
Templates are saved only when a workflow has proved reusable and the user asks
to keep it.

A template is `teams/<name>/team.json` plus a `TEAM.md` that explains when to
choose it and how to integrate its results. Each task in `team.json` has `id`,
`agent`, `goal`, and `dependsOn`. A task may start only after every task in
`dependsOn` has finished and its output has been checked. Ready independent
tasks may run concurrently; a dependency chain runs in order. Templates do not
install as native agent profiles.

`pnpm skills validate` rejects saved templates with unknown agents, missing
dependencies, duplicate task IDs, or dependency cycles.
