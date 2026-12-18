---
name: personal-knowledge
description: "Find or organize private personal notes, domain concepts, commands, bookmarks, learning materials and inbox items. Use for explicit save, collect or note requests and prior knowledge lookup. Project implementation details belong to project-knowledge."
---

# Personal Knowledge

Follow [knowledge-rules](<{{REPO_ROOT}}/generated/knowledge-rules/SKILL.md>).
Search first. Resolve returned paths in the `knowledge/` vault under `{{REPO_ROOT}}`.

```sh
node "{{REPO_ROOT}}/scripts/skills.ts" note search "<terms>" --scope personal --read-only
node "{{REPO_ROOT}}/scripts/skills.ts" note list --scope personal --category tools
node "{{REPO_ROOT}}/scripts/skills.ts" note add personal/tools/git/常用命令 --tag commands --alias Git
```

Use English directories and primarily Chinese filenames and prose. A plain note
works. Add a useful title, summary, aliases, tags, sources or `when_to_read`
when helpful. Preserve custom properties and handwritten content. Keep one
subject per note and link related material rather than copying it.

- Use `business/` for general domain knowledge, `technology/` for development,
  `tools/` for utilities, `infrastructure/` for systems, and `ai/` for AI topics.
  Keep commands under the topic with the `commands` tag for navigation.
- In `collections/`, group by resource type (e.g. open source, websites, articles)
  then by subject heading. Check for an existing URL or project first. Maintain
  a short Markdown table with link, description and why it matters. Link any
  deeper analysis separately.
- Capture unclassified items in `inbox/待整理.md` with title, source, short
  description and date. When sorting, propose destinations and duplicates.
  Only remove an item after approved filing succeeds.
- `life/` is separate. Use `--scope life` only for explicit personal-life
  requests. Never include these entries in shared navigation or development tasks.

A save request covers that item only. Otherwise propose updates for approval.
Do not overwrite a note just because its title matches.
