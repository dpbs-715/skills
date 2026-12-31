---
name: team-workflow
description: "Use for /team-workflow, $team-workflow, requests for subagents, independent review, competing solutions (Arena), parallel deliverables or coverage (Swarm), adversarial review (Interrogate), or a team proposed by agent-routing. Confirm one task-specific plan before launch. Skip ordinary direct role use, solo comparisons and routine reviews."
---

# Team Workflow

The lead coordinates the task and judges the results. Follow the applicable
[agent-routing rules](<{{REPO_ROOT}}/rules/agent-routing/RULES.md>) without
restarting role selection. If no task was provided, ask for it. Do not launch
for a solo request, a simulation or a preview of the team plan. A request for
agents to design or review something is not permission to implement it.

## Choose the mode

Use the requested mode or choose by the result needed. Read the matching guide
before proposing assignments. Counts below are suggestions, excluding the lead.

| Mode | Use when | Suggested subagents |
| --- | --- | --- |
| [Collaboration](references/collaboration.md) | Different responsibilities contribute to one result | Smallest useful set of roles |
| [Arena](references/arena.md) | Independent candidates solve the same problem | 3 |
| [Swarm](references/swarm.md) | Produce independently checkable items or cover a defined scope | Based on independent slices |
| [Interrogate](references/interrogate.md) | Challenge one design or implementation from different angles | 2–3, or 1 for a single independent check |

For Collaboration and Swarm, start with what the user can accept independently.
Give each deliverable one owner for research, production, self-checks and
corrections. One worker can own several items. Split stages only when
specialist expertise, a dependency or an independent check warrants a handoff.

Combine modes only for distinct requested outcomes. Include all phases in one
plan. Work directly if there is no useful independent assignment.

## Confirm once before launch

1. Check what the current host can actually run without starting a trial agent.
   In Pi CLI use the available subagent extension; in Codex use the exposed
   subagent tools. In Pi Roam check `api("pi__subagents__tools")` when code
   mode is available. Use the generic role instructions below, with paths on
   the worker's machine, not Pi CLI profiles or server-only paths.
   Do not assume model selection or inheritance. If a
   requested model is unavailable or ambiguous, explain the issue and offer
   supported choices before launching anyone. Never silently substitute models,
   providers or a host default. If no delegation tool exists, disclose that and
   offer direct work instead.
2. Reuse the user's choices for this task. If the user already authorized the
   exact work, mode (including an unambiguous description), count and models,
   do not ask again. Otherwise **ask once and wait**. Show the proposed mode,
   total subagents, each assignment and model together. Suggest the current
   model where supported. Let the user accept, adjust the count or models, or
   choose direct work. For example: “Arena: three independent designs, all on
   the current model. I'll compare them. Proceed, adjust, or work solo?”
3. A clear answer completing or approving that plan is enough. Silence, a
   preview, or approval of a different task is not. Do not ask per worker or
   phase. If the user declines delegation, continue directly. Confirm only
   changes outside the approved plan, such as extra workers, different models
   or expanded scope. Never persist model choices. Save a reusable team
   template only on explicit request.

## Coordinate and verify

- Use matching roles under `{{REPO_ROOT}}/agents/`, reusing loaded definitions.
  Otherwise assign a scoped general agent. Give each worker the goal, inputs and revision, scope,
  permitted actions, deliverable and check. Require it to work without further
  delegation. Track its ID, assignment and role. Reuse active or accepted work;
  a repeated reference is not another assignment. Deliberately independent
  candidates have distinct slots even when their roles match.
- Run independent tasks within host limits. Isolate concurrent writers in
  separate worktrees or serialize them. Never have two writers in one checkout.
  The lead checks prerequisites before dependent work, integrates accepted
  outputs and verifies the combined result. If the user changes scope, update
  affected assignments before accepting their results.
- The lead independently checks each deliverable against the agreed criteria.
  When corrections are in scope, return defects to the original owner with
  evidence and the expected result. Avoid taking over the owner's work during
  review. Recheck the revised output and any affected integration.
- Collect actual evidence, changes, skills used, checks and unresolved issues.
  Resolve disagreements against the requirements, sources and tests, not votes.
  The lead alone adjudicates; do not dispatch a separate judge or tie-breaker.
  Return unresolved product or preference choices to the user.
- On launch or execution failure, stop further dispatch and report the failure
  and missing coverage. Preserve completed results. Never silently replace a
  worker or count incomplete, blocked or cancelled work as a pass.
- If an owner becomes unavailable or repeated corrections stall, explain the
  blocker and propose a handoff. Confirm changes outside the approved plan
  before proceeding. Give the next owner the current brief, artifacts, checks
  and unresolved issue.

## Role configuration

- When the host supports selecting an installed native role, select that role explicitly. A task label such as "UI designer" does not load a role by itself. Use the approved model for each assignment; a role's default must not override that choice.
- For a generic subagent, include the absolute paths to the chosen role's `AGENT.md` and `agent.json` in its assignment and require it to read both before work. Resolve `rules` relative to `{{REPO_ROOT}}`. For matching names in `skills` and `agentOnlySkills`, pass the `SKILL.md` paths from their folders under `{{REPO_ROOT}}/generated/` without preloading the list. Require the subagent to follow applicable rules and load only skills whose triggers match its assignment, including any explicit-request condition. Do not assume it inherits the lead agent's context. If the host cannot access these files, provide the relevant instructions in its assignment; report any required configuration that remains unavailable.
- Ask the subagent to identify the role and skills it actually used in its result. Check this against the assignment before crediting a repository role in the report. A general agent with no repository role must be reported as such.

## Completion report

After the overall result, include a compact table in the user's language with one row per subagent task:

| Subagent / task | Repository role | Work completed | Deliverables and verification | Status |
| --- | --- | --- | --- | --- |

Use the actual task name or a short unambiguous identifier, the manifest's role name, and links to deliverables when available. Include skills actually used when they help explain the contribution; a configured skill list is not evidence of use. Report failed, blocked, cancelled, or unverified work accurately. Briefly describe the lead agent's integration and final verification after the table. If no subagents ran, say the lead agent completed the work directly and omit the table.

A role's skill list is not a permission boundary. Team approval does not expand
file access, allow writes during a review, or authorize publication.
