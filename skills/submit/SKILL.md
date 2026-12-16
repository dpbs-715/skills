---
name: submit
description: Submit existing changes through an Issue, associated branch, commit/push, and PR or MR. Use for /submit, $submit, or requests for this workflow. Use to <target> then merge to review and merge into that target, or to <first> then <final> for two reviewed merges and final cleanup. Ask how to group independent features before making changes. Exclude generic form submission, feature implementation, and standalone commit, push, Issue, or PR requests.
---

# Submit

Requires Git and either GitHub CLI (`gh`) or GitLab CLI (`glab`).

**Response language:** `-ch` means Chinese even for an English prompt;
`-en` means English even for a Chinese prompt. The option controls the whole
reply from its first line, including simulations and previews, not just Git
content. On continuation, keep the same submission's previous explicit choice
unless changed. Otherwise default to English.

Turn existing changes into one or more reviewable PRs/MRs with associated Issues
and branches. Load the applicable workflow instructions once per submission.
Batch independent reads with the initial repository inspection. On continuation,
load the skills for the remaining stages and reuse verified results from earlier
stages. The underlying skills are:

- `{{REPO_ROOT}}/skills/create-issues/SKILL.md`
- `{{REPO_ROOT}}/skills/cpush/SKILL.md` (including its commit and push dependencies)
- `{{REPO_ROOT}}/skills/create-pr/SKILL.md`

This skill coordinates scope, grouping, and handoffs. Keep platform commands,
templates, metadata, duplicate checks, and verification in the underlying
skills. The explicit handoffs below specialize their standalone branch behavior.
Read the references below only when their condition applies.

## Invocation and language

```text
$submit
$submit to develop
$submit to develop -ch
/submit to develop -en
/submit -ch to v1.9.0 then merge
/submit -ch to v1.9.0 then test
```

Plain `submit to <target>` leaves the PR/MR open.

Use the current working tree and relevant current-branch commits as input.
Extract the language flag anywhere before parsing targets. Forward the resolved
flag to every handoff. Write all headings, questions, previews, blockers,
reports and proposed or published text in that language, including Issue and
PR/MR titles and bodies, reviews and commit subjects. Keep branch names,
identifiers, commands, mandatory template text and Conventional Commit tokens
intact. For example, with `-ch` write `docs: 修正 README.md 中的拼写错误`,
not `docs: fix typo` followed by a promise to use Chinese.

Resolve the target from the explicit argument, then a documented project
submission target, then the repository's actual default branch. Validate refs
and remote mappings using create-pr; do not guess main, master, or origin.

With `then`, require an explicit target and exactly one operand after `then`.
Resolve incomplete or extra stages before any writes. Match the exact lowercase
operand `merge` before interpreting the operand as a branch:

- `to <target> then merge` authorizes review and merge of each group's PR/MR
  into that target. Load `{{REPO_ROOT}}/skills/review-pr/SKILL.md` and its
  review dependencies during preflight.
- `to <first-target> then <final-target>` authorizes both reviewed merges.
  Read [the two-stage merge workflow](references/merge-chain.md) once step 1 finds new work
  or a verified unfinished submission, before asking scope questions, and follow its scope, Issue, branch, and
  worktree cleanup rules. To name a literal second branch called `merge`, use
  `then refs/heads/merge` and resolve that exact branch as the final target.

Once scope is settled, invocation authorizes Issue and branch creation, the
eligible local branch rename below, committing, normal pushes, PR/MR creation,
and the scoped cleanup in step 5. Proceed without per-phase confirmation. Do not
rename if the user asks to keep the original branch, checkout, or changes.
Requests to keep the checkout unchanged or keep its changes also skip step 5.
An explicit request to preview, show the plan first, or avoid submission limits
the work to inspection and drafting, with no Git or remote mutations; then read
[the preview workflow](references/preview.md) and follow it instead of writing.
Do not implement new features or rewrite published history.

## 1. Inspect and settle scope

Inspect repository guidance, status, staged and unstaged diffs, relevant untracked
files, and current-branch commits relative to the target. Distinguish already
committed work from new changes. Identify existing Issue/branch/PR associations
from verified repository evidence or user-provided links. For a GitLab host,
read [the GitLab host checks](references/gitlab.md) before making API reads,
including in previews.

For repeat or interrupted submissions, read [the resume rules](references/resume.md)
before settling scope.

### After a push timeout

A timeout does not authorize a retry. First inspect the **current checkout**
(branch, HEAD, status and diff), the **exact remote ref** on the push project,
and **existing PRs/MRs** from that source in the target project, across target
branches. Wait for all three results. Neither a recorded mapping nor a local
commit proves publication.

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

### Scope decisions

If there are no new changes and no verified submission with unfinished steps,
return verified existing results when applicable or say there is nothing to
submit. Stop before comparing promotion scope or asking about grouping. A clean
checkout with a verified unfinished submission can still resume.

Map candidate groups to their files, hunks, and commits. Use step 2 to plan
whether to reuse, adopt, or transfer each group. For a new branch, use the
resolved PR/MR target as the base unless repository evidence or an approved
dependency plan requires a different base. Account for source-only commits;
do not assume they will be present when starting from the target.

Check direct repository-local dependencies identified in the proposed changes,
even for a single group. Use the tree the submission will start from (the
verified branch tip for reuse or adoption, the actual base for a new branch)
plus only the planned transfer or pending changes. Inspect the relevant paths
read-only, for example with `git ls-tree` on the source and starting trees;
account for planned additions, deletions, and renames. A tracked asset in the
original checkout is not automatically in an isolated submission. Do not scan
the whole repo, copy an out-of-scope path, or bypass file guards to check it.

Ask about outstanding scope decisions in a single message before any writes:

- If independent features or fixes need grouping, describe them and ask
  whether to combine them in one Issue, branch, and PR/MR, submit each
  separately, or use a custom grouping. Multiple files, tests, and documentation
  for the same feature do not by themselves require a grouping question.
- Name any shared changes that prevent a clean split and any missing dependency
  paths. Ask for the needed scope or base decision, or to leave the dependent
  work out. Never silently include another group's work or an unapproved file.
- Include any scope question required by the two-stage merge workflow.

Use decisions the user has already given. Continue directly when none are
needed. Otherwise wait for the outstanding answers before writing.

Before the first write, complete one shared preflight for all confirmed groups:

- Verify the underlying skill files, including commit and push, are readable.
- Check Git, the selected platform CLI, and authentication for the resolved host.
- Confirm the Issue destination, source/push repository, target repository and
  branch, and each group's exact branch base and transfer plan using the
  underlying skills.
- Confirm the dependency check still holds for each settled plan. Reuse prior
  checks when their inputs are unchanged. If a required path is missing or
  cannot be verified, resolve that blocker before creating any Issue, branch,
  or worktree.
- Verify each group can reach its branch without losing work or mixing scopes.
  Stop on known conflicts or material ambiguity before creating resources;
  do not repair conflicts as part of preflight.
- For groups submitted from an isolated worktree, record the original checkout,
  branch and HEAD, and the exact index entries and on-disk contents, modes, or
  absence of the paths being transferred. Record which local changes each group
  carries so step 5 can verify them against the pushed result.

Carry forward the verified host, project IDs, branch mapping and CLI
capabilities. Read help for the specific operation when its supported flags
matter. Keep dependent writes in order; review-pr owns the pre-merge refresh of
revisions, approvals, checks, and discussions.

## 2. Create or reuse each Issue and associated branch

Process confirmed groups sequentially using their preflight plans. Resolve the
Issue separately: reuse an explicitly supplied or verified associated Issue
covering the group. If none exists, use create-issues to create it from the
actual group's problem, scope, and acceptance criteria.

1. Prefer a suitable verified associated branch or the source of a matching
   open PR/MR. If a suitable existing branch lacks an association, use the
   platform's supported in-place association when verified in preflight. Do not
   rename published branches or replace an existing PR/MR to force a link. If
   an existing matching request cannot be used safely, stop before writing and
   explain the blocker instead of submitting the same work again.
2. Otherwise adopt the current branch only when the [same-project GitLab
   conditions](references/gitlab.md#adopt-the-current-local-branch) are met.
   Do not apply this rename to GitHub or forks.
3. Otherwise use create-issues' associated-branch workflow for the resolved
   Issue and transfer only the confirmed group. Keep the original branch. Use
   an isolated worktree when needed to separate scopes or keep the original
   checkout or changes in place. Verify the resulting diff before committing.

When reusing or adopting a branch, skip create-issues' automatic branch creation
and checkout. When the Issue already exists and a new branch is needed, run
only its branch workflow. A search hit or branch name alone does not establish
an association; follow create-issues' duplicate checks.

Do not ask again merely because confirmed changes are uncommitted. This
specializes create-issues' standalone dirty-worktree prompt and batch
no-checkout default. Preserve the original work through publication. Do not
stash, discard, reset, overwrite, or force-push user work. Stop on conflicts or
ambiguous transfers instead of repairing history or broadening the group.

## 3. Commit and push on the Issue branch

Verify the branch association and confirm its diff and outgoing commits contain
only the confirmed scope. For an adopted GitLab branch, validate the planned
association before committing and verify it on the server after the first push.
Run cpush only for outstanding work on the planned source branch, with the
resolved push destination, selected language and group scope. Skip completed
commits and verified pushes. Never run an initial cpush on the PR/MR target.

Use commit's verification policy without adding another test pass.

## 4. Create the linked PR/MR

After pushing, refresh the remote tip, Issue association and PR/MR search.
An earlier empty search may be stale. Require a verified source and association
and no conflicting request before creating anything. Run create-pr with the
explicit source branch, resolved target, Issue reference and selected language.
Pass only observed check results for that revision into the request body.
An existing commit is not evidence that tests passed; if results are missing,
mark verification as unknown. Do not push an already synchronized branch.

In ordinary submission and `then merge`, use a closing Issue reference only when
the PR/MR completes the Issue. Use a non-closing reference for partial work and
for every request in the two-stage merge workflow.

Reuse a matching open PR/MR instead of creating a duplicate. Do not change its
title, body, or target without authorization. Attach created PRs to the current
task when the environment provides that capability.

## 5. Clean up verified local duplicates

Run this step only for groups submitted from an isolated worktree. Skip it if the
user asked to keep the original checkout unchanged or keep its changes. After
every group has a pushed source branch and a verified PR/MR, read
[the local cleanup rules](references/cleanup.md) and follow them before
reporting completion, with no extra confirmation or wait for merge. They back
up the original checkout's affected paths before cleaning only verified
duplicates; later or unrelated edits stay in place. Never use a repository-wide
reset or clean.

## Completion and recovery

After step 5, for `then merge`, pass each verified PR/MR link and the selected
language to review-pr. Follow its review, guarded merge, remote verification,
and resolved-Issue rules. Report the link and actual outcome for each group.
If a required check or approval blocks a merge, identify the pending request
and reason. On retry, reuse verified requests and resume unfinished work even
if the checkout is clean. This mode adds no promotion or branch cleanup step.

For two named targets, continue with the two-stage guide after step 5.
Verified previous requests can resume the remaining stages with a clean checkout.

Report verified Issue and PR/MR links, branch and target, commit identifiers,
and actual check results. Use IDs if URLs are unavailable; never invent links.
A closing reference is not a closed Issue.
Distinguish created resources from reused ones
and report both names for any in-place rename. If isolated worktrees were used,
report their paths, the step 5 backup path, the original file paths cleaned, and
any retained duplicates and the reason.

On failure, stop subsequent groups. Report completed and blocked steps and
preserve created resources. On continuation, start with step 1, not the last
command. Use the selected language for the response itself, not just its drafts.
