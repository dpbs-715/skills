# Repo Notes

See [README.md](README.md) for setup and [docs/linking.md](docs/linking.md) for host-specific installation details.

- Write maintained skill, rule, and role instructions in English.
- Edit directory skills under `skills/`, document sources under `rules/` or `knowledge/`, and role sources under `agents/`. Put role selection criteria in `agent.json`'s `description`. Register each skill source once. Declare role-only skills only in the owning manifests' `agentOnlySkills`; never mix shared and role-only declarations for a name.
- Change shared sources in `meta.template.ts`, shared host layouts in `scripts/lib/defaultTargets.ts`, and private overrides in `meta.ts`. Preview `pnpm skills migrate` before any authorized migration. Preserve local changes, third-party installations, and upstream content under `vendor/`. Never edit `generated/` by hand. Use `sync` for pinned sources, `update` only for requested upgrades.
- Keep live agent and MCP configuration in member repositories. Keep private `local/` state out of generated bundles and commits.
- Reuse `projectBindings.ts` for binding resolution and `integrationContracts.ts` for validation. Keep ordinary integration queries read-only.
- Save team templates only when the user asks.
- Run `pnpm test`, `pnpm lint`, and `pnpm typecheck`.
