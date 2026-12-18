---
name: project-knowledge
description: "Look up, initialize or maintain project knowledge and feature maps, repository conventions, architecture, operational procedures and verified troubleshooting guidance. Use for /project-knowledge, documented project work and changes affecting durable project facts."
---

# Project Knowledge

Follow [knowledge-rules](<{{REPO_ROOT}}/generated/knowledge-rules/SKILL.md>).
Use the exact discovered workspace name as project ID and member keys for
repositories. Keep multiple workspaces separate. For a standalone project use
its established ID or agree one before creating notes. Do not create a workspace
or duplicate checkout paths. Follow project-workspaces before entering another
repository. A lookup never grants access or authorizes implementation.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" note list --project <id> --read-only
node "{{REPO_ROOT}}/scripts/skills.ts" note search "<topic or error>" --project <id> --read-only
node "{{REPO_ROOT}}/scripts/skills.ts" note add context/projects/<id>/features/<area>/<feature> --summary "<purpose>" --tag <area> --alias "<Chinese name>" --source "<member>:<path or symbol>"
```

## Build and update the map

Under `knowledge/context/projects/<id>/` in the skills checkout, use English Markdown
with a title, short summary, tags, sources and relevant Chinese aliases. Keep
`INDEX.md` for navigation. Create only useful topics:

- Explicit initialization: investigate the requested system or module. Start
  with `overview.md` and `architecture.md` where useful. Record system purpose,
  boundaries and service relationships. Identify unexamined parts; do not
  generate placeholders. For `repositories/<member>/`, keep only member-specific
  architecture and conventions. Link to authoritative project guidance.
- `features/<area>/<feature>.md`: explain purpose, business rules and key code
  locations across clients and services. Trace the flow through entry points,
  permissions, state, APIs and data relationships as relevant. Note affected
  consumers, pitfalls, design reasons and supporting evidence. Split out only
  complex independent topics. Link to general business notes. Do not copy entire
  schemas or turn a map into a mandatory live acceptance test.
- Keep shared decisions in `decisions/`, environment-specific deployment in
  `operations/`, and confirmed symptom, cause and remedy in `troubleshooting/`.
  Host-specific facts belong in `context/infrastructure/servers/<alias>.md`;
  use `network/` or `services/` there for shared infrastructure.
- During development update only changed, verified knowledge. Check existing
  notes first, correct stale references in place, and distinguish confirmed facts
  from unverified interpretations. No dated task diary, release receipts or raw
  output. If initialization or correction is blocked, report the gap.
