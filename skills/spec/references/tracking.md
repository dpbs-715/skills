# Native tracking

## Edit Markdown directly

Read the relevant part of the current file, make a focused edit and check
the diff. Preserve other contributors' changes. If the source changed,
reconcile it before retrying. No CLI call is needed for ordinary edits.

- Edit the body, requirements and task checkboxes in place. Use `- [ ]`
  and `- [x]` with a concrete acceptance check. IDs are optional. Keep
  referenced IDs stable. Only `tasks.md` counts when present, otherwise
  the checklist in `plan.md` counts. Reopen affected checks on scope changes.
- In the YAML at the top of `plan.md`, change `draft` to `active` when work
  starts. Use `paused` for a real stop. Add a short `progress` string only
  for a shared blocker or next step. Remove it when stale.

```yaml
status: paused
progress: "The map needs the API region identifier. Check the mapping with web."
```

## Append a decision

Record a consequential choice, discarded approach or reversal only when
the reason would otherwise be lost. Supply the choice and reason. Add a
phase or task ID, a short evidence reference and a result when known.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" spec decision "<id>" --cwd "<project>" --workspace "<workspace>" --what "Aggregate totals in the API" --why "Pagination omits regions outside the current page" --phase T02 --evidence "api:tests/regions.test.ts"
```

The first entry creates `decisions.tsv` beside the plan. Rows contain UTC
time, phase, decision, reason, evidence and result. Use `--result` for a
known outcome. Append corrections. Check the last rows before retrying an
uncertain write. Skip routine task updates and avoid copying the log elsewhere.

## Close or archive

When an accepted change affects product behavior, update the affected
topic in `productDirectory` in place, following the owner's review process.
Keep it useful on its own. Leave drafts, cancelled proposals and technical
history in the change. Skip product edits for internal refactors.

Mark `completed` only after the work and required checks pass. Use `cancelled`
only for confirmed cancellation. Leave closed records intact. On explicit
archive, verify the selected change and the returned destination.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" spec archive "<id>" --cwd "<project>" --workspace "<workspace>"
```

Only the selected change moves to `<directory>/archive/YYYY/MM/<id>/`
using the current UTC month. Archiving leaves product documents untouched.
