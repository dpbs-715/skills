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

A timeout does not authorize a retry, even if no request URL was recorded.
First inspect the **current checkout** (branch, HEAD, status and diff), the
**exact remote ref** on the push project, and **existing PRs/MRs** from that
source in the target project, across target branches. Wait for all three
results. Never batch a write with the reads that decide it. Neither a recorded
mapping nor a local commit proves publication.

Use create-pr's source search, including the source project for forks; verify
the target, diff and state. For a merged request, check inclusion in the
target before resuming remaining work. A previously published branch that
disappeared is not a new first push. Do not recreate it automatically.

For an adopted branch's first push, use this decision table in order. It takes
precedence over the normal push and request creation defaults:

| Observed state | Only permitted next action |
| --- | --- |
| Any check unavailable, local scope changed, or unexpected remote tip (even an ancestor) | Stop without writing. Report what needs verification. |
| A request from this source targets a different branch or covers different work | Stop and ask about that request. It is **not** a missing request. Do not open a parallel one. |
| Remote ref exists but the server has not confirmed the Issue association | Stop. Even an exact HEAD match does **not** permit creating an MR. |
| Expected tip, scope and association; matching open request | Reuse it. Do not push or create. |
| Expected tip, scope and association; confirmed no request | Skip push; proceed to step 4 only. |
| Both ref and request confirmed absent | Normal push to the recorded ref only. Repeat the remote checks before step 4. |

For any other combination, reconcile the evidence without writing. Never
suggest a forced update to resolve uncertainty. Preview remains read-only.
