---
name: project-knowledge
description: "Use for /project-knowledge, project feature work, architecture decisions, troubleshooting and operations. Find relevant feature maps and prior decisions before acting, check affected notes after verification, and initialize project knowledge on request."
---

# Project Knowledge

Follow [knowledge-rules](<{{REPO_ROOT}}/generated/knowledge-rules/SKILL.md>) for
when to look up, update or leave notes alone. Reuse it if already loaded.
Use the exact discovered workspace name as project ID and member keys for
repositories. Keep multiple workspaces separate. For a standalone project use
its established ID. Without one, continue from local evidence and agree on
an ID only if a note needs to be created. Never guess an ID, create a workspace
or duplicate checkout paths. Follow project-workspaces before entering another
repository. A lookup never grants access or authorizes implementation.

## Find the relevant topic

1. On first use in an unfamiliar project, use its existing `INDEX.md` and
   `overview.md` under `knowledge/context/projects/<id>/` for orientation.
   Skip missing pages. For a known topic go straight to a scoped search.
2. Search by feature or symptom. Try a Chinese alias, exact error or symbol
   separately on a miss. All words in one query must match. Use summaries and
   `when_to_read` to choose which notes to open. Follow links only as needed
   for this decision. Check claims against the actual code or environment.
3. When investigating specific code or checking the final changes, look up
   relevant `sources` as well. Use the member key and repository-relative
   path or symbol. Include the old reference for a move or deletion. Each
   `--source` selects an exact match and the list combines matches. A hit
   calls for verification. A miss can mean the note lacks that reference.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" note search "<topic or error>" --project <id> --read-only
node "{{REPO_ROOT}}/scripts/skills.ts" note list --project <id> --source "web:src/OrderForm.vue" --source "api:saveOrder" --read-only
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

After verification, compare the affected passages and their `sources` with
the final behavior. Correct only the relevant text and stale references.
Link to the owning topic from other notes. When supported versions, customers
or environments differ, explain the conditions together. A local change alone
cannot establish behavior in another version or a deployed environment.

For a genuinely new topic, use a stable name and cite the few paths or
symbols that establish the rule. If initialization or correction is blocked,
report the gap.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" note add context/projects/<id>/features/<area>/<feature> --summary "<purpose>" --tag <area> --alias "<Chinese name>" --source "<member>:<path or symbol>"
```
