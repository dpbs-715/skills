---
name: create-issues
description: Create or draft high-quality GitHub or GitLab issues with the official `gh` or `glab` CLI. Use whenever the user asks to file, open, submit, preview, or batch-create issues from bugs, requirements, TODOs, logs, or review findings. Create immediately when requested, add suitable existing metadata, and create an associated branch by default; preview or omit the branch only when the user asks. Do not use for merely explaining or reviewing an existing issue.
compatibility: Requires Git and either GitHub CLI (`gh`) or GitLab CLI (`glab`) for the selected host.
---

# Create Issues

Turn unstructured work into a clear GitHub or GitLab issue. Keep the interaction
light: perform routine read-only checks silently, make safe inferences from the
repository, and interrupt only for a decision that materially affects the result.

## Defaults

- Write issue titles, authored body content, previews, and results in English.
  Use Chinese with `-ch` and English with `-en`; treat either flag as an option,
  not issue content.
- Treat “create,” “file,” “open,” or “submit” as authorization to create the
  issue immediately. Do not add a separate preview or confirmation step.
- If the user asks to “draft,” “preview,” “show me first,” or approve before
  creation, show the final draft and wait without making external changes.
- Assign the issue to the authenticated CLI account that creates it by default.
  Honor an explicit request for another assignee or for no assignee instead.
- After creating an issue, create and check out an associated branch by default.
  Skip it only when the user asks for no branch or only an issue.
- Ask one consolidated question only when blocked by an ambiguous destination,
  a high-confidence duplicate, missing material facts, or an unsafe branch
  operation. Do not ask about details that can be inferred or safely omitted.

Preserve repository-mandated template text unless translation was requested.
Keep identifiers, paths, commands, code, logs, error messages, and URLs unchanged.

## Workflow

### 1. Resolve the destination

Resolve the platform and repository from, in order:

1. an explicit host and repository;
2. a supplied repository URL;
3. the current repository's matching Git remote.

Use `gh` for GitHub and `glab` for GitLab. Confirm the platform from the user's
project, repository instructions, or a verified host mapping. Treat a host name
containing `gitlab` as a clue only.

For GitLab, take the full HTTP(S) project URL from the specified project or
matching remote. Preserve the scheme, host, port, and full path. Strip the
clone-only `.git` suffix from clone URLs and use a verified web URL for SSH
remotes. If the platform, project, or required development remote is ambiguous,
ask before running platform commands. Never fall back to the default GitLab host.

Pass an explicit repository argument to every Issue command:

```sh
gh ... --repo [HOST/]OWNER/REPO
glab ... --repo "<full-project-url>"
```

Check Git, the selected CLI, and host authentication before creation. If
GitLab remote work is needed, check authentication first with
`glab auth status --hostname <host>` and confirm the reported REST API
endpoint matches the resolved instance. Use the project's domain or IP with
any explicit port and omit the scheme.
On failure, stop remote work and provide the login command for that host.
For GitLab, use `glab auth login --hostname <host> --api-protocol <http-or-https>`
with the same host and the confirmed protocol. Preview-only work can continue
locally. Identify unverified metadata. Do not install software, request tokens
in chat, or bypass authentication through an API.

Prefer normal CLI commands. When a required operation or field is unavailable,
authenticated `gh api` or `glab api` may target the same resolved host and
repository within the user's authorized scope. For `glab api`, pass
`--hostname <host>` and use the verified project ID or URL-encoded full path
for project requests. If the flag rejects a port, use the bare host only when
it is authenticated for the same protocol, host, and port. Explain the fallback
briefly. Changing transport alone does not require confirmation. Honor CLI-only
and preview-only restrictions. Do not bypass permissions or broaden scope.

### 2. Gather only useful context

Read relevant repository guidance, issue templates, labeling conventions, and
the evidence named by the user. Prefer a matching template and preserve its
required headings. Never invent versions, reproduction results, owners,
deadlines, or acceptance criteria.

Choose a concise, searchable title and a body containing only useful sections.
Separate facts from inference, redact secrets, fence relevant logs, and use
repository-relative paths when collaborators need to resolve them.

Select the smallest confident set of existing labels unless the user opts out.
Validate requested metadata where practical. Never create labels, milestones,
or other repository configuration implicitly. If nonessential requested
metadata does not exist, omit it, continue, and mention the omission in the
result; ask only when that field is central to the request.

Unless the user overrides the default, set the assignee to the account
authenticated against the resolved destination host. Use GitHub's `@me`
shortcut. For GitLab, resolve the authenticated account's username for that
host and pass it explicitly; do not infer it from the local Git author.

### 3. Check duplicates

Search open and closed issues in the exact destination using distinctive title
terms, error identifiers, and component names:

```sh
gh issue list --repo OWNER/REPO --state all --search "<terms>"
glab issue list --repo "<full-project-url>" --all --search "<terms>"
```

Pause only for a high-confidence duplicate describing the same underlying work;
show its number, title, state, and URL. Weak keyword matches and merely related
issues do not block creation.

### 4. Draft or create

For preview-only requests, show the destination, complete title and body,
metadata, and planned branch, then wait.

For creation requests, proceed without preview confirmation. Write the body to
a temporary Markdown file to preserve formatting and avoid quoting problems:

```sh
gh issue create --repo OWNER/REPO --title "<title>" --body-file <body-file> --assignee "@me"
glab issue create --repo "<full-project-url>" --title "<title>" --description "$(cat "$issue_body_file")" --assignee "<authenticated-username>" --yes
```

For GitLab, set `issue_body_file` to the temporary Markdown file path. The quoted
command substitution passes its contents as one description argument; do not use
the unsupported `--description-file` flag.

Pass arguments discretely; do not build an `eval` string. Include every selected
metadata field supported by the CLI and capture the issue number or IID and URL.

For a batch, create issues in the requested order. If one fails, stop unless the
user explicitly allowed partial continuation. Report successes and failures;
never delete successful issues as an automatic rollback.

## Associated branch

Unless the user opted out, create the branch immediately after the issue. Before
creating the issue, confirm that the local repository matches it, resolve the
remote default branch, and inspect the working tree. After the issue number is
known, check that the proposed branch does not already exist. Never stash,
discard, reset, overwrite, or force-push user work.

Follow a documented repository convention, subject to the GitLab rule below.
By default, use a short English description of the issue when generating a
branch name, including in previews and with `-ch`. Treat existing pinyin branch
names as legacy.

Use the following format when the repository has no documented branch format.

```text
<issue-number>-<type>-<short-description>
```

Examples: `123-fix-login-timeout`, `124-feat-export-orders`.
GitLab branches must start with `<IID>-` and contain no `/` (e.g. `22-fix-login`,
not `any/22-fix-login`) so GitLab can associate them with issues.

For GitHub, use the native linked-branch command:

```sh
gh issue develop <number> --repo OWNER/REPO --base <base> --name <branch> --checkout
```

Use `--branch-repo` when development happens in an approved fork.

For GitLab, create the branch from the resolved remote base and push it to the
same project:

```sh
git fetch <remote> <base>
git switch --create <branch> <remote>/<base>
git push --set-upstream <remote> <branch>
```

If uncommitted work would be carried to or conflict with the new branch, ask
whether to create it without checkout or let the user handle the changes first.
Do not push to an upstream project when development belongs in a fork.

For a batch, use non-checkout branch operations so every associated branch is
created without repeatedly changing the working tree. Check out a branch only
when the user identifies which issue to start. If branch creation fails after
issue creation, preserve the issue and report the exact failed step.

## Result

For GitLab, use the issue's actual web URL from CLI output or the API's
`web_url` field, including for duplicate reports. If the URL is missing and
the IID is known, read it with
`glab issue view <iid> --repo "<full-project-url>" --output json`.
If the lookup yields no web URL, report it as unavailable.

Keep the response compact:

```md
Created issue `<repo>#<number>`: <title>
URL: <issue-url>
Branch: `<branch>` from `<base>` (<created and checked out | created remotely | skipped | failed>)

Notes:
- <duplicate check, omitted metadata, partial failure, or other relevant detail>
```

For a batch, return one entry per issue and clearly associate each branch with
its issue. Omit `Notes` when there is nothing useful to add.
