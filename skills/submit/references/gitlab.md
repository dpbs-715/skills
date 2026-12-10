# GitLab host checks

Read this when the resolved host is GitLab (GitLab.com or Self-Managed),
before GitLab API reads, including in preview-only work.

Use the [shared GitLab CLI host checks]({{REPO_ROOT}}/skills/create-issues/references/gitlab-api.md)
for authentication and API requests. Authentication keeps the explicit port;
raw API calls may need verified checkout context instead. If the server
advertises a clone URL on a different host, verify that it identifies the same
project as the remote.

Use normal branch and MR endpoints for the current user's permissions and merge
status. Query administrative settings only when they answer an outstanding
requirement. Leave nonessential metadata to its owning skill.

## Adopt the current local branch

Plan adoption only when the Issue, source/push repository, and MR target are in
the same verified GitLab project and all of these checks pass:

- One confirmed group covers all outgoing commits, the MR diff to the resolved
  target, and the checkout's staged, unstaged, and untracked work. There is no
  unrelated work to separate and no need to replay or rewrite commits to fit
  the target.
- The checkout is on a named development branch that is not the default, either
  submission target, protected, shared, or in use by another worktree. There is
  no in-progress Git operation or unresolved index state. The user has not
  asked to keep the original branch, checkout, or changes.
- The branch is local-only according to verified evidence. Check tracking and
  push configuration, existing PR/MR evidence, and remote refs for the current
  name and any known alternate destinations. A missing upstream or a failed
  remote lookup does not prove the branch is local. If publication or ownership
  is uncertain, do not adopt it.

Once the Issue is verified or created, use its IID and create-issues' GitLab
naming rules to resolve the new name. Record the Issue URL, checkout, HEAD, old
and intended names, and push repository in the task history. Confirm the exact
intended ref is absent from the push repository. Keep the current name if it
already qualifies; otherwise confirm the new name is free locally. Stop on an
unexpected ref or unverified lookup rather than overwriting or switching plans.

Before `git branch -m -- <old> <new>`, recheck that the checkout and scope still
match the inspected state. Never force rename or create another local branch or
worktree for adoption. After renaming, verify the old ref is gone and the current
branch has the same HEAD, index, and on-disk changes, including untracked files.

For the first push, pass the exact intended destination ref to cpush. If that
ref has appeared unexpectedly, stop before updating it; do not rebase to fit it. Before opening the MR,
verify that the pushed ref has the expected tip in the Issue's project and
matches [GitLab's issue-prefix rule](https://docs.gitlab.com/user/project/repository/branches/#prefix-branch-names-with-a-number)
for that verified Issue. A local rename alone does not establish the server
association.
