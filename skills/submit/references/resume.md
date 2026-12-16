# Repeat invocations and resumed submissions

Resume from verified facts, not the last command's exit status. Reuse the
recorded Issue, checkout, original and intended refs, expected commit, project
mapping, scope and language. If a local rename is pending, recheck eligibility
and name availability; if complete, keep the renamed branch. Do not start a
replacement Issue or branch.

Compare candidate changes with the actual content of verified associated
branches and PRs/MRs, including merged results in the target. Use diffs and
commit/patch equivalence, not matching titles or commit hashes alone, to
distinguish already submitted work from new changes. Exclude verified submitted
portions from the new submission scope without changing the original working
tree or index.

- If everything is already submitted, resume only unfinished steps, such as
  opening a missing PR, and return verified results.
- For partial overlap, carry only the verified new changes; ask if they cannot
  be separated reliably.
- Do not reuse a closed or merged PR as an open submission for new work.

## Uncertain push

Use [submit's timeout checks](../SKILL.md#after-a-push-timeout) even if no
request URL was recorded. Never batch a write with the reads that decide it.
Use create-pr's source search, including the source project for forks; verify
the target, diff and state. For a merged request, check inclusion in the
target before resuming remaining work. A previously published branch that
disappeared is not a new first push. Do not recreate it automatically.
