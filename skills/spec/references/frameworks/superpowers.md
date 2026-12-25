# Superpowers

Use `spec list` for `docs/superpowers/plans/*.md`. Select the matching
plan by its stem and use `spec resume <id>`. Follow the plan's linked design
or relevant spec under `docs/superpowers/specs/`. Check global constraints
and the current task's dependencies before continuing.

A local `.superpowers/sdd/<plan-stem>/progress.md` may contain execution
evidence. The helper checks the owning plan path, including disambiguated
directories and the ledger's first line. Only use a matching ledger. Compare
completed task numbers against the plan, commits and current working tree.
Missing or conflicting evidence leaves progress uncertain, especially after
a handoff to a different machine. Do not count every example or step in a
plan as a completed task.

Respect project-specific paths and execution rules. Never run a workspace
creation script during lookup, start subagents from a saved plan or create
a second execution record. Use the original workflow for authorized writes.
