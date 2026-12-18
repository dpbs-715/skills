# Skill Feedback

When a skill, rule, or role maintained by this repository causes a reproducible
problem, record it locally even if a workaround let the original task succeed.
Collect feedback in a trusted personal checkout only. Do not record ordinary
business failures or publish feedback externally. If local writes are
prohibited, summarize the finding in the task response only.

## Record a problem

1. Read the maintained source and reproduce the problem with an isolated
   fixture or a read-only check. For a missing reference, use the maintained
   file that contains it. Make clear what was reproduced locally; do not claim
   it affects upstream unless verified independently.
2. Pass one JSON report to the local command. Use `--input -` to read standard
   input, or `--input <json-file>` to read an existing private file.

   ```bash
   node "{{REPO_ROOT}}/scripts/skills.ts" feedback report --input -
   ```

   | Field | Content |
   | --- | --- |
   | `component`, `source` | Maintained component name and repository-relative source file |
   | `title`, `impact` | Observable failure and its effect on the task |
   | `operation`, `failure` | Stable one-line command or instruction name and error code or message |
   | `steps`, `cause`, `recommendation` | Expected and actual result, cause or hypothesis, and suggested fix with a check |
   | `sourceDigest` | Optional SHA-256 of the source used for reproduction |

   Use placeholders. Leave out business code, account or repo names, URLs,
   credentials, absolute paths, and raw output. The command does not redact the
   report. If the evidence cannot be described safely, summarize it in the
   original task only.
3. Continue the original task and return the saved or existing report path.
   If collection is disabled or saving fails, summarize the finding in the
   task response. Do not enable collection on the user's behalf, create an
   Issue, or retry through a different storage path. Reporting a defect does
   not authorize changing the maintained component.

## Prevent recurrence

Treat `local/skill-feedback/reports/` as a queue of open problems. When fixing
a maintained component, check the reports for its source and observed failure.
Use the saved report path when available. This also applies to fixes made in
a later session.

For an authorized fix, check related paths for the same cause. Stay within
scope. Prefer the first effective option below, not all six:

1. Remove the cause by design, such as deriving two lists from one source.
2. Use types to make invalid combinations impossible.
3. Reject invalid input with a script or validator that explains the fix.
4. Add a regression test for observable behavior.
5. For agent decisions, evaluate what the agent actually does. Pair a trigger
   case with a similar request that should not activate the skill.
6. Clarify instructions where judgment is still needed. Do not repeat a
   reliably enforced check as another reminder.

Whichever option you choose, test the fix. Show that any new check catches
the original failure and accepts the corrected case. A passing format check
alone does not prove that agent behavior changed.

## Remove a resolved report

Verify the fix against the report's reproduction on the affected workflow,
including the installed rule or skill when applicable. Keep the report if the
change only works around the problem or verification is incomplete.

After verification, remove only the exact matching regular report file in
that checkout's reports directory and confirm it is gone. An already absent
report needs no action. Preserve other reports and the collection setting.
Report the verified fix and cleanup result, including any removal failure.
