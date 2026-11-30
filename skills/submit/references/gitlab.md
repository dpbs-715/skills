# GitLab host checks

Read this when the resolved host is GitLab (GitLab.com or Self-Managed),
before GitLab API reads, including in preview-only work.

Follow create-issues and create-pr for GitLab authentication and API checks.
This includes passing `--hostname <host>` and using the verified project ID
or URL-encoded full path during preflight. If the server advertises a clone URL
on a different host, verify that it identifies the same project as the remote.

Use normal branch and MR endpoints for the current user's permissions and merge
status. Query administrative settings only when they answer an outstanding
requirement. Leave nonessential metadata to its owning skill.
