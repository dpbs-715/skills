# Maintainer notes

The [0.9.3 command reference](https://github.com/easysoft/zentao-cli/blob/v0.9.3/docs/command-reference.md)
defines the supported actions and minimum site versions. Check both personal
and scoped queries against a bound site when changing the CLI dependency.

Use a page size small enough to exercise multiple pages. Compare the total
and unique IDs with the full returned array. Check that project, product and
assignee fields survive projection. For screenshot tests use the full Bug
detail because list rows may contain editor placeholders.
