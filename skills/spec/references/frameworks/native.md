# Native product documentation and plans

Use the paths returned by `spec discover`. In a mixed checkout, use
`spec resume <id> --use native` for the selected change and product path.
Respect the document owner's instructions. Report an unavailable owner.

- `productDirectory` (default `docs/product/`) holds the current, accepted
  behavior by feature. Write for teammates who may never use this skill.
  Cover relevant user flows, business rules, permissions and edge cases.
- `directory` (default `docs/.spec/`) holds `changes/<id>/` and `archive/`.
  Keep proposals, tasks, decisions and implementation history here.

Read only the affected product topics. Cite each by its path relative to
the owning repository so the reference survives archival. Create a topic
only when needed. Documenting existing behavior alone needs no plan.
Discovery creates neither directory.

## Record a change

Use `spec list` and `spec resume <id>` to check likely matches across
repositories. Preserve existing status and unrelated edits when clarifying
requirements. For a new change choose a
stable local date and short slug. Letters including Chinese, digits,
underscores and hyphens work. Keep the ID if the title changes.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" spec new 2026-12-01-procurement-dashboard --title "Regional procurement totals" --cwd "<project>" --workspace "<workspace>"
```

This creates only `plan.md`, with a heading and draft metadata. Edit that
file directly. Keep `id` and `created`. Use workspace keys in `repositories`
and relative file references. At clarification, keep the new plan in
`draft`. Record the goal, confirmed rules and acceptance checks. Add the
approach when known. Keep future behavior out of `productDirectory`
until the implemented change is accepted.

## Choose the smallest useful set of files

- Keep the checklist in `plan.md` unless its size, multiple contributors or
  dependencies justify `tasks.md`. Move the checklist when splitting it.
- Add `spec.md` for complex behavior or `verification.md` for substantial
  evidence. Link existing requirements, research and contracts in place.
- Keep shared blockers in the plan's optional `progress` field. Record
  consequential trade-offs once in this change's `decisions.tsv`.

Follow [tracking](../tracking.md) for milestones, decisions and closure.
Keep credentials, personal notes, transcripts and raw logs out of the change.
