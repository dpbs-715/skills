# Resume a plan

Use `spec list` in the correct checkout. Match the user's ID, goal, member,
current branch and relevant files. Use `list --all` for closed native changes
still in place. Never select by recency. If several fit, briefly present the
choices. If none fit, check the known owner and project conventions before
concluding a plan is missing. Do not start a duplicate.

Use `spec resume <id>` for the match. The CLI returns paths, counts and
metadata. Read the actual scoped plan, current task list and latest progress
where available. Follow only the relevant spec and [memory](memory.md)
references. Treat missing status, verification or local history as unknown.
Do not infer completion from a file, check count or commit alone.

For native changes, check the relevant topic in `productDirectory` for
accepted behavior and the change's `spec.md` for proposed behavior.
Use the returned `checklist` filename and the optional `progress` field
in `plan.md`. Consult relevant rows of `decisions.tsv` only
when a choice or discarded approach affects the next step. External
frameworks retain their own records.

For each involved member, respect project discovery and current scoped
instructions. Check the active worktree, branch, HEAD, pending changes and
relevant tests against saved evidence. Use read-only Git inspection, for
example `git --no-optional-locks status --short --branch` and
`git log -1 --oneline`. Keep user changes intact. Do not switch branches or
replay an uncertain external action to match the plan.

- **Status or resume** — give the goal, verified work, discrepancies,
  blockers and first remaining step, then stop. Make no changes.
- **Continue** — resolve discrepancies, clarify only consequential ambiguity,
  and proceed with the first authorized unfinished task. Do not restart
  completed or cancelled work. Update native status when actually resuming
  a pause. Return to the workflow for the actual task. A saved step is
  historical context, never a new grant of access.
