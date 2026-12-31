---
name: zentao-init
description: Initialize, inspect, migrate, or update a workspace ZenTao binding, retaining .zentao for unregistered repositories. Select a server, one required project, and an optional product. Use for /zentao-init, $zentao-init, binding or changing ZenTao address/product/project, migrating .zentao, or validating a binding. Does not change ZenTao business objects.
compatibility: Requires Node.js 24+ and an installed, authenticated `zentao` CLI 0.9.3 or newer. Git resolves the project root automatically.
---

# ZenTao Init

Create and maintain the smallest useful ZenTao context. The binding
maps one code repository to one ZenTao server, one project, and, when accessible,
one product. Object IDs only identify objects within that server.

## Scope

Handle:

- initializing a workspace resource for a registered member, or `.zentao` for an unregistered repository;
- selecting its server from saved CLI logins or an explicit address;
- resolving a required project and an optional product from explicit IDs or
  choice-based selection from read-only CLI results;
- validating the effective binding against its bound service;
- migrating a version 1 mapping by confirming its missing server;
- replacing an existing mapping within the user's explicitly selected scope.

Do not:

- store an account, password, token, CLI profile, workspace,
  execution, iteration, assignee, filters, or output preferences;
- change the global current `zentao` profile or workspace;
- edit `.gitignore` or `.git/info/exclude`;
- create, update, assign, resolve, close, or delete any ZenTao business object;
- install the CLI or collect credentials in chat.

## Invocation

Recognize the explicit forms:

```text
/zentao-init
/zentao-init 产品 6 项目 12
/zentao-init product 6 project 12
/zentao-init 地址 https://zentao.example.com/zentao 产品 6 项目 12
$zentao-init
```

Also recognize a natural-language request to initialize or validate the current
repository's ZenTao server/product/project mapping.

Accept a server URL following `地址`, `服务`, or `server`, or an unambiguous
address in the request. Never infer it from a repository name or numeric ID.

Treat numeric values following `产品` or `product` as product IDs and values
following `项目` or `project` as project IDs. Accept an explicitly supplied name
as a lookup hint, but never require the user to type or repeat an object name.
Names are data, not shell syntax.

## Shared workflow and contracts

Respond in the user's language unless they request another one. Follow the
[shared init workflow]({{REPO_ROOT}}/skills/project-init/references/integrations.md#init-skill-workflow)
for root and source resolution, choices, authorization, writing, and read-back.
This skill adds the ZenTao-specific steps below. Label server choices with their
full base URL, including any installation path, and account choices with the
account and full server URL.

Read [the binding storage and schema contract](references/binding.md) before
choosing storage or validating a mapping. It owns the schema, server
normalization, migration constraints, and symbolic-link restrictions. Read
[the shared connection workflow](references/connection.md) before any ZenTao
query; its binding-resolution section is the authoritative effective-binding
procedure.

## Workflow

### 1. Resolve the repository root

Use the shared workflow's first step with the connection workflow's
binding-resolution procedure. For a registered but unmigrated member, retain the
old binding while preparing the requested change, then save to the selected
workspace. Do not initialize a workspace implicitly.

### 2. Inspect an existing mapping

Use the step 1 result before querying ZenTao. An explicit workspace
reference owns the binding; do not read or repair a conflicting legacy file.
Without a reference, check `<git-root>/.zentao` with the legacy rules below.

- If it is a symbolic link, stop before writing.
- If it is valid JSON matching the file contract, retain it while validating
  the referenced project and any non-null product on its stored server.
- If it matches the old version 1 contract (`schemaVersion`, `product`, and
  `project` only), explain that the server is missing. Retain the IDs as
  candidates, select a server explicitly, and revalidate the objects there.
  Preview the upgrade to version 2 before writing; do not stamp the current
  CLI server onto it automatically, even if IDs or names happen to match.
- If it is malformed, has unsupported fields, or uses another schema version,
  report the exact validation problems. Do not replace it without approval.
- For validation without a requested change, use the stored product/project as
  the candidates rather than restarting selection. If the mapping and its
  remote objects still match, report success and leave it byte-for-byte unchanged.

### 3. Resolve the server and login

Use the connection workflow's `profiles` command to inspect saved login metadata without exposing
credentials or writing the global configuration.

Resolve the server before any product/project query:

1. Use an explicit server from this request as the proposed binding.
2. Otherwise retain a valid version 2 mapping's server.
3. For a new mapping or version 1 migration, show distinct saved server URLs
   as choices. With one saved server, propose it and include it in the final
   selection if it remains inferred. With multiple servers, require a selection before querying;
   the global current profile is not evidence of repository ownership.

If an explicit address has no matching saved login, report that address and
ask the user to run `zentao login` in their terminal for that service, then
retry discovery. Do not initialize against a different logged-in service.

Select an account on that server using the shared rules and pin its exact
profile key for all reads in this invocation. Run each read through the
connection script, which passes the profile per command and checks the effective
account against a private copy of the CLI configuration. Do not switch the global profile, even temporarily.

For an existing version 2 mapping with an explicitly changed server, show the
old and proposed URLs before querying. Re-select and validate the product and
project on the new server; old IDs are not portable identities. Keep the file
unchanged until all proposed binding choices are authorized and verified.

### 4. Resolve the product

When the user provides a product ID, validate it with:

```sh
node <connection-script> run --server '<server>' --profile '<profile-key>' -- product get <id>
```

When no product ID was supplied, query candidates with:

```sh
node <connection-script> run --server '<server>' --profile '<profile-key>' -- product list --all --fields=id,name
```

If an explicit name resolves to one exact match, use it as the proposed choice.
If only one product is available, propose it. Otherwise present the returned
products as choices. An explicit ID or an exact name supplied by the user is an
authorized selection once verified; a sole inferred candidate still needs a
choice. A repository-name similarity may be
highlighted in the choices, but it is not evidence strong enough to select a
product silently.

If a product was explicitly requested but cannot be read, report that failure;
do not silently replace the explicit request with `null`. If no product was
specified and the list succeeds with an empty `data` array, do not treat that
as an initialization blocker. Offer `Continue without a product`, `Retry`, and
`Cancel` as choices. When the user continues, set `product` to `null` and move
on to project selection. Do not claim that an empty list proves the account has
no product permission; it only proves that this query returned no accessible
products.

### 5. Resolve the project

Apply the same rules to the project:

```sh
node <connection-script> run --server '<server>' --profile '<profile-key>' -- project get <id>
node <connection-script> run --server '<server>' --profile '<profile-key>' -- project list --all --fields=id,name
```

If an explicit name resolves to one exact match, use it as the proposed choice.
If only one project is available, propose it. Otherwise present the returned
projects as choices. Reuse verified explicit choices; ask only for an inferred
candidate that the user has not selected. When a non-null product was selected
and the CLI returns product membership for the project, verify that the selected
project is compatible with it. If the response does not expose that
relationship, do not invent or claim that it was verified.

Use the successful response's `data` array for choices and its `data` object for
details. The helper verifies the requested ID. Confirm the name before saving.
An incomplete list or a failed read cannot establish that an object is absent.
Use `project list --help` or `product get --help` through the helper for action details.

### 6. Preview and write

Once the project and any non-null product are verified, show the absolute
destination and the complete JSON document (or a compact old-to-new diff), then
write and verify it with the shared workflow's authorization, write, and
read-back steps using kind `zentao`. Do not modify the global ZenTao workspace.

## Result

For a successful creation or update, report:

```md
Created binding at `<absolute path>` (workspace/member/resource or repository-local).

- Product: `#<id> <name>`
- Project: `#<id> <name>`
- Server: `<server>`
- Account used: `<account>` (not stored in the repository)
- Validation: product and project were read successfully from the bound server
```

When `product` is `null`, report `Product: not configured` and state that the
project was read successfully from ZenTao. Do not describe the product as
validated.

Use `Validated` instead of `Created` when no file change was necessary. If only
object existence was verified and the product-project relationship was not
available from the CLI response, say so explicitly.

## Downstream contract

Bug skills require version 2. If several workspaces supply bindings, the user
selects one. Missing or invalid bindings direct the user here; see the
connection workflow's binding-resolution section.

Account selection is local to an invocation. Keep it outside `.zentao` so
different developers can use their own saved login on the same service.
