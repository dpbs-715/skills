---
name: team-workflow
description: Use when the user asks for multiple agents or a team workflow, or applicable agent-routing instructions request delegation of bounded specialist work. Bind repository roles, coordinate tasks, collect results, and verify the combined deliverable. Direct use of a role without delegation does not need this skill.
---

# Team Workflow

Use this skill for user-requested collaboration or delegation requested by applicable [agent-routing rules]({{REPO_ROOT}}/rules/agent-routing/RULES.md). Build the smallest useful team for the current task using roles from `{{REPO_ROOT}}/agents/`. This skill owns task coordination; each role owns its specialist instructions. Respect a user's request to avoid delegation, and apply relevant roles directly instead.

1. Start from the user's concrete task and build the smallest useful task plan. Select roles and dependencies for this run. Keep the plan in the current task; save a reusable template under `{{REPO_ROOT}}/teams/` only when the user asks.
2. Inspect the selected roles under `{{REPO_ROOT}}/agents/`, reusing the agent.json and AGENT.md already loaded for each role. If no role fits a needed task, use a general agent with a clearly scoped assignment instead of inventing a specialist.
3. Record prerequisites for each task. Start a dependent task after the lead agent has checked and accepted its prerequisite outputs. Independent ready tasks may run concurrently within the host's limits.
4. For every delegated task, specify its objective, relevant context, owned files or subject area, expected output, and validation. Bind its role configuration using the instructions below. Track the returned subagent identifier or task name together with the assigned role and task.
5. Avoid assigning overlapping edits to the same files. When isolation is available and useful, give coding agents separate worktrees or branches. Keep the final integration with the coordinating agent.
6. Collect each result with the role used, skills actually used, evidence, changed files, unresolved questions, and verification. Resolve conflicting findings against sources and tests, then verify the assembled result. When the user changes scope, update affected assignments and check their results against the latest scope before accepting them.
7. Report the final outcome and include the completion report below. Identify work that could not be completed and why.

Reuse an active or accepted assignment for the same role and objective instead of dispatching it again when a document links back to this workflow. Follow the routing rules' per-agent loading deduplication. Include in each subagent assignment that it should perform the assigned work without restarting team selection or delegating further unless explicitly required. New findings can justify a bounded follow-up; a repeated reference alone cannot.

## Role configuration

- When the host supports selecting an installed native role, select that role explicitly. A task label such as "UI designer" does not load a role by itself.
- For a generic subagent, include the absolute paths to the chosen role's `AGENT.md` and `agent.json` in its assignment and require it to read both before work. Resolve `rules` relative to `{{REPO_ROOT}}`. For matching names in `skills` and `agentOnlySkills`, pass the `SKILL.md` paths from their folders under `{{REPO_ROOT}}/generated/` without preloading the list. Require the subagent to follow applicable rules and load only skills whose triggers match its assignment, including any explicit-request condition. Do not assume it inherits the lead agent's context. If the host cannot access these files, provide the relevant instructions in its assignment; report any required configuration that remains unavailable.
- Ask the subagent to identify the role and skills it actually used in its result. Check this against the assignment before crediting a repository role in the report. A general agent with no repository role must be reported as such.

## Completion report

After the overall result, include a compact table in the user's language with one row per subagent task:

| Subagent / task | Repository role | Work completed | Deliverables and verification | Status |
| --- | --- | --- | --- | --- |

Use the actual task name or a short unambiguous identifier, the manifest's role name, and links to deliverables when available. Include skills actually used when they help explain the contribution; a configured skill list is not evidence of use. Report failed, blocked, cancelled, or unverified work accurately. Briefly describe the lead agent's integration and final verification after the table. If no subagents ran, say the lead agent completed the work directly and omit the table.

If the user invokes this skill without a task, ask for the task before delegating. Do not spawn agents for tasks that have no meaningful independent parts. Do not treat a role's skill list as a runtime security boundary: some hosts expose other installed skills to every agent. Follow explicit user instructions even when they differ from a role's default skill list.
