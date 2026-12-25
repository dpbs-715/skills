# OpenSpec

Use `spec list` for non-archive directories under `openspec/changes/`.
Use `spec resume <id>` to locate the selected documents. Read relevant
`context` and artifact `rules` from `openspec/config.yaml` if present.
Use the applicable project schema and instructions for custom layouts.

Read only the affected baseline `openspec/specs/<capability>/spec.md`
and the selected change's proposal, design, delta specs and tasks as needed.
Distinguish current behavior from a proposed change. Task checkboxes describe
implementation progress. Do not infer acceptance or archival from them.

Use the project's own workflow for authorized creation, updates, verification
and archiving. The `spec` helper reads the existing sources. Do not create a
native copy, run initialization or install the CLI to fill a missing artifact.
