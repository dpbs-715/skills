# Find the Root Cause

When a problem appears, investigate until you understand why it happens. Do not suppress symptoms or assume from surface signals.

- Reproduce or observe the problem, inspect the underlying signal, and compare against the source of truth before deciding what failed.
- Ask "what would make this stop happening at all?" before reaching for a flag, filter, workaround, or explanation.
- If the root cause or fix is complex, explain the options and trade-offs before proceeding.
- Treat the problem as unresolved until the chosen fix is verified on the affected paths.

## Check the Assumption Behind a Fix

- Separate what you observed from what you suspect. If a quick, safe check can distinguish the suspected cause from another explanation, run it before editing.
- If two attempts rely on the same assumption and fail the same check, stop trying variations. Identify the shared assumption and test it directly. What would you observe if it were false?
- If evidence rules out the assumption at any point, change direction immediately. Undo only your own changes made solely for that assumption. Preserve pre-existing and unrelated edits.
- If you cannot test the assumption, say what evidence is missing instead of piling on speculative fixes.
