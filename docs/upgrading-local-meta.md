# Upgrading a Local `meta.ts`

A fresh installation needs only `pnpm skills init`. It writes a Git-ignored
`meta.ts` with `export default {} satisfies LocalMeta` if the file is absent.
Do not copy `meta.template.ts`. See [Rendering and linking](linking.md) for
override syntax and host destinations.

## Existing installations

Full legacy files with named exports still work. The loader derives overrides
in memory; it never rewrites the file during `init`, `status`, `sync`, `link`
or `validate`. An invalid file is an error, not a reason to install defaults.

1. If your old revision still tracks `meta.ts`, save it outside the checkout
   before updating. Keep a copy of the old **shared** `meta.template.ts` too
   if available. Restore the private file after switching to the new revision.
2. Preview from this checkout:

   ```bash
   pnpm skills migrate
   # Optional: compare to the shared template from the original installation.
   pnpm skills migrate --base ./local/old-template.ts
   ```

   Use only trusted TypeScript: the loader evaluates these modules. The preview
   prints the proposed local file and inherited additions without writing. Keep
   the output private. Check host selections, custom directories, exclusions,
   vendor mappings and permission rows **before** running `init` or `link`.
3. Apply only after review, repeating `--base` if used for the preview:

   ```bash
   pnpm skills migrate --write
   # Or: pnpm skills migrate --base ./local/old-template.ts --write
   ```

   The command resolves the new settings, checks that they survive serialization,
   saves the original bytes under `local/meta-backups/`, then replaces the file
   by rename. It refuses symlinked files and backup directories. Repeating the
   command on a default-export override file is a no-op. Custom TypeScript logic
   is captured as **current values**, not as executable expressions or comments.
   For dynamic choices, keep the old file or port the logic manually.
4. Check `pnpm skills status`. Run `pnpm skills init`, `pnpm skills sync`,
   `pnpm skills link`, then `pnpm skills validate`. Use `pnpm skills note reindex`
   before `link` if `knowledge/INDEX.md` is absent. Never use `update` merely
   to refresh a checkout; it deliberately changes the dependency locks.

### Detecting additions and exclusions

- The old source names and `Skill` values identify names that the installation
  knew about. A registered skill omitted from `installableSkills` stays out of
  global links. An omitted name known to a selected default skill directory
  stays excluded there. Explicitly empty lists stay empty.
- Names not known to the old file are inherited as additions. If a user erased
  **all** traces of a source, the file alone cannot distinguish that from an
  older installation. Supply the previous shared template with `--base` to
  identify removals, or set explicit exclusions in the override file. The base
  is used for migration only; it is not consulted on each ordinary command.
- A legacy host subset stays a subset. Matching rows become default target keys;
  custom paths, permission rows and custom lists that cannot be represented as
  default selections stay literal. Convert a literal directory row to `from`
  if it should inherit future skills. A customized vendor entry replaces that
  vendor as a unit. Check old copied descriptions and vendor mappings in the
  preview: without a historical baseline, differences are treated as local.
- Role-only membership now comes from `agents/*/agent.json`. The Vue, GSAP,
  design, visual-artist, Three.js and PostgreSQL packages need no extra local
  role-only list. Remove obsolete local mappings, such as retired design
  vendors, only after checking for local work. Preview `pnpm skills cleanup`.

### Recovery

On a migration error the original stays in place. If a later check fails,
keep any intervening edits separately, copy the exact backup printed by the
command back to `meta.ts`, and check `pnpm skills status` again:

```bash
cp 'local/meta-backups/meta-<id>.ts.bak' meta.ts  # replace with the reported backup path
```

Restoring `meta.ts` does not undo links, staged gitlinks or previous host JSON
changes. Keep backups. Review [installation records](linking.md#unlinking)
before changing hosts: only recorded settings can be safely restored. For an
older installation check omitted paths and permissions manually.

## Antigravity

The default desktop grants cover `skills/`, `agents/`, `rules/`, and `generated/`.
Migration keeps custom grants. If an old row grants `read_file({{REPO_ROOT}})`,
review [the current host layout](antigravity.md#local-configuration) before
switching to it. Remove a previously installed checkout-wide grant manually in
the App after verifying the four narrower grants. New grants are opt-in.

## OpenCode

Review `permission.external_directory` before enabling the OpenCode JSON object
row. Older configurations may still request `'*': 'ask'`. Defaults no longer
set `*`. Review [opt-in permissions](linking.md#permission-changes-are-opt-in)
before granting access; migration is not permission to change host settings.

## Apifox Credentials

Apifox tokens are optional and live in this checkout's `local/apifox/credentials.json`.
The old `~/.config/apifox-skills/credentials.json` location is not read automatically.
Follow the [connection contract](../skills/apifox-init/references/connection.md)
for explicit migration. The old upstream Apifox submodule was replaced by the
local `apifox` and `apifox-init` skills. Configuration migration never moves
credentials, changes project bindings or contacts these services.
