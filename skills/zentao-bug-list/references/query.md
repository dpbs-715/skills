# Query execution

Resolve the binding, exact profile and requested filters in the main skill.
Use the shared helper with verified arguments. Include the same workspace
selector on every call when required.

## Personal list

For the selected login's assigned Bugs use the case-sensitive `assignedTo`.

```sh
node <connection-script> run --root '<repository>' --profile '<exact-key>' -- \
  my bugs --browse-type=assignedTo --order-by=id_asc --all --page-size=200 \
  --fields=id,title,severity,pri,status,assignedTo,openedDate,product,project
```

This list can span several projects. Match the bound project or explicitly
requested bound product before counting. Match `assignedTo` against the
selected account. A successful empty personal response is a valid result.

The personal operation requires ZenTao 22.5 / biz13.5 / max8.5 / ipd5.5 or
newer. On unsupported route or version (`E2010`), use the scoped list.
If non-empty rows lack usable scope or assignee fields, inspect the full list
without `--fields` and use the scoped list if still unverifiable. If independent
evidence contradicts an empty result, check the exact browse value and compare
the scoped list with the same login. Keep the two result sets separate.
Report authentication, configuration, permission and network errors directly.

## Scoped list

For another assignee, all assignees or the fallback above, use the project ID.

```sh
node <connection-script> run --root '<repository>' --profile '<exact-key>' -- \
  bug list --project=<project-id> --order-by=id_asc --all --page-size=1000 \
  --fields=id,title,severity,pri,status,assignedTo,openedDate,product,project
```

Only for an explicit whole-product request, replace `--project=<project-id>`
with `--product=<product-id>` from the binding. Keep cross-project rows and
label ownership as described in the main skill. The endpoint supplies the
scope. Apply assignee filtering locally because scoped endpoints can ignore
personal browse values.

## Complete the read before filtering

- Add `steps` to `--fields` on either entry for keyword searches. Use the field
  only for filtering. Keep raw rows free of client-side filters and limits.
- With `--all`, the CLI fetches all pages. The helper checks `meta.processingScope`,
  `total`, `returned`, `hasMore` and `truncated` against `data`. De-duplicate
  by ID and investigate missing or duplicate rows before claiming a complete
  count. Use the main skill's filters, global ordering and display limit last.
- On a pagination error such as `E2008`, retry a consistent read or report
  incomplete results. If the response exceeds the helper's size or time
  limit, replace `--all` with `--page=1`. Iterate with the same arguments
  and effective `meta.pageSize` until `meta.hasMore` is false. Require
  consecutive pages, a stable total and a matching unique row count.
  Never combine a failed automatic read with a new page sequence.
- Inspect action help with `my bugs --help` or `bug list --help` through the
  same helper. The offline CLI version does not establish server support.
