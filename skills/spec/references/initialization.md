# Configure `spec` explicitly

Only `spec init` and `project-init` may enable, disable or configure `spec`.
Use the [workspace contract](<{{REPO_ROOT}}/generated/project-init/references/workspaces.md>)
and the actual working directory. Reuse earlier choices. If `spec init` has
no workspace, help the user register one through
[project-init](<{{REPO_ROOT}}/generated/project-init/SKILL.md>). Offer the
current repository alone or membership in the intended existing workspace.
Ask only for missing choices. Carry the `spec` selection into that save.
A malformed map needs diagnosis, never replacement by a new map.

For `project-init` include the top-level mapping directly in its complete
workspace save only when selected. The minimal opt-in is `spec: { enabled: true }`.
An example for shared documents in an existing member named `docs` follows.

```yaml
spec:
  enabled: true
  framework: auto
  storage:
    type: workspace
    owner: docs
    directory: docs/.spec
```

For an existing workspace, run the requested alternative from this list.
Each accepts `--workspace <name>` to select among matching maps.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" spec init --cwd "<project>"
node "{{REPO_ROOT}}/scripts/skills.ts" spec init --cwd "<project>" --framework auto --storage repository
node "{{REPO_ROOT}}/scripts/skills.ts" spec init --cwd "<project>" --storage workspace --owner docs --directory docs/.spec
node "{{REPO_ROOT}}/scripts/skills.ts" spec init --cwd "<project>" --storage local
node "{{REPO_ROOT}}/scripts/skills.ts" spec init --cwd "<project>" --disable
```

- A bare init enables `spec`, preserving prior settings. Omitted framework and
  storage default to `auto` and `repository` on first setup. Supplying storage
  replaces that whole choice. Disabling retains settings and documents.
- `auto` detects OpenSpec, Spec Kit or Superpowers in each active checkout,
  falling back to `native`. A fixed `native`, `openspec`, `spec-kit` or
  `superpowers` applies across the workspace. Prefer auto for mixed projects.
  A global skill installation alone says nothing about a particular repository.
- Native `repository` stores documents in the initiating checkout. Resume
  there for a cross-repository task. `workspace` uses one named member
  from any participating checkout. Both use `docs/product/` for current
  product documentation and `docs/.spec/` for changes and archives.
- A custom `directory` is the workflow path relative to the owner. Only
  its final component may be hidden, and only as `.spec`. For example,
  `design/.spec` pairs with `design/product`. A visible path such as `design`
  keeps `changes/`, `archive/` and `product/` directly inside it.
- `local` keeps those three directories under `local/spec/<workspace>/` in
  this private skills checkout. Only clients sharing it see the documents.
  Use a repository for handoff to other developers.
- External plans stay in their own framework layout. Changing storage or
  framework changes future lookups. Flag any known previous location before
  switching. Never migrate, duplicate or remove existing work implicitly.

Re-run `project discover` after saving. Verify the selected map and report
the effective selection, including the owner when shared. No plan, member
directory, knowledge note or framework setup is part of activation.
