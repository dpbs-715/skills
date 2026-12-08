# Repo Notes

See [README.md](README.md) for setup and [docs/linking.md](docs/linking.md) for host-specific installation details.

- Write maintained skill and rule instructions in English.
- Edit directory skills under `skills/`, document sources under `rules/` or `knowledge/`, and role sources under `agents/`. Put role selection criteria in `agent.json`'s `description`. Register role-only skills in `agentOnlySkills` in both the configuration and the owning role's manifest.
- Change shared defaults in `meta.template.ts` and machine-specific choices in `meta.ts`. Preserve existing local customizations and upstream content under `vendor/`.
- Keep live agent and MCP configuration in member repositories. Keep private `local/` state out of generated bundles and commits.
- Reuse `projectBindings.ts` for binding resolution and `integrationContracts.ts` for validation. Keep ordinary integration queries read-only.
- Save team templates only when the user asks.
- Run `pnpm test`, `pnpm lint`, and `pnpm typecheck`.
