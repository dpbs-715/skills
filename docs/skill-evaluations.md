# Skill evaluations

`pnpm test` and `pnpm skills validate` check local evaluation JSON, matching skill
names, unique IDs, required case fields, assertions when present, and portable
input files. They do not run a model or establish that a skill behaves correctly.

Keep `evals/evals.json` beside the source `SKILL.md` for directory skills
or `RULES.md` for registered rules. Use the registered skill name and resolve
inputs relative to that source directory. For example, the
[engineering cases](../rules/engineering/evals/evals.json) use
`engineering-rules`. Rule cases stay in the source tree.

Each case has `id`, `prompt`, `expected_output`, `files`, and preferably
short, independently checkable `assertions`. Keep
trigger cases in `evals/trigger-evals.json` as an array of `query` and boolean
`should_trigger` entries. Include near misses that share vocabulary but need a
different workflow, alongside positive cases.

For a behavior evaluation:

1. Select the cases affected by the change. Snapshot the old skill bundle before
   editing and keep both versions' input fixtures identical. For rule comparisons,
   snapshot the topics too and render each entry against its own source tree.
   A copied generated entry can still point at the live topics.
2. Run old and updated versions in separate, fresh agent contexts using the same
   model and tool inventory. Give each run its skill path and case input. Use
   temporary repositories and fake CLIs for workflow cases; never use live
   credentials, real remote writes, database writes, or SSH as evaluation fixtures.
3. Save each run's output and action evidence outside the skill source, then
   grade each assertion against that evidence. Distinguish observed tool calls
   from a plan that merely says the right thing. Check trigger cases using the
   normal skill catalog; do not force-load the candidate skill for those runs.
4. Report model, cases, passes/failures, untested boundaries, and whether the run
   checked simulated plans or actual execution. Review failures before updating
   instructions; repeat affected cases after changes.

Start with first pushes, preview versus Draft state, coordinating skill calls,
scope/credential selection, and recovery after partial failure. Keep model
evaluation opt-in: ordinary unit tests remain deterministic and offline.

## Manual frontend label check

Ask the [frontend engineer](../agents/frontend-engineer/AGENT.md) to review this
example using its [frontend rules](../rules/frontend/RULES.md). Give the agent
only the scenario, then compare its answer with the checks below.

> A supplier has the name `Example`, code `K1` and numeric ID `10`. The supplier
> column shows `K1`, the detail page shows `Example (K1)` and the selector
> shows `Example` with value `10`. The API filters and saves by numeric ID.
> A separate Supplier Code column shows `K1`. What should change?

- Expect `Example` in all three name displays. Keep `K1` in Supplier Code
  and numeric `10` in the selector, filter and submission.
- Repeat without a name. If the supplier directory maps `K1` to `Example`,
  expect `Example`. Without a match, expect the project's empty-value convention.
  The code column and bound values must stay unchanged in both cases.

## Manual frontend help check

Give the [frontend engineer](../agents/frontend-engineer/AGENT.md) this task
in a sample dialog with a template selector, an editable title and a Save button.

> Selecting a template fills in the title. Users can edit it. Saving creates
> a new version. Keep edits if saving fails.

- Inspect the normal editing state. Verify the behavior without any new
  explanation or help icon. In review, expect the agent to flag a new footer
  that restates the default and version rules.
- Repeat with an explicit request for help about the title. Accept a nearby
  tooltip or another accessible pattern used by the project. If the request
  specifies a persistent hint under the title, check that it stays visible.
- In each variant, reject a save. The edited title and the error should be
  visible without opening help.

## Opt-in Pi comparisons

Use an installed Pi with an explicitly chosen, authenticated model. This sends
fixture prompts and skill text to that model and can incur charges. It is not
part of `test` or `validate`. Example (two runs per version per commit case):

```sh
pnpm eval:compare kimi-coding/k3 HEAD commit:1,commit:2,commit:3 2
pnpm eval:compare kimi-coding/k3 HEAD submit:1,submit:8,submit:10,submit:20,create-pr:5,review-pr:2
pnpm eval:compare kimi-coding/k3 HEAD trigger:positive,trigger:negative
pnpm eval:compare kimi-coding/k3 9807557 engineering:1
```

When the baseline already includes uncommitted changes, save it **before**
editing. The snapshot command runs offline without calling a model. Its digest
can replace the Git revision argument on the same machine:

```sh
base=$(node scripts/evaluations/compare.ts --snapshot)
# Edit the candidate, then run only the affected cases.
pnpm eval:compare kimi-coding/k3 "$base" submit:22:absent,submit:22:race,submit:22:conflict
pnpm eval:compare kimi-coding/k3 "$base" submit:8,submit:9,submit:10,submit:11,submit:23,submit:24
pnpm eval:compare kimi-coding/k3 "$base" engineering:1,engineering:3,engineering:4 2
```

The first tree comes from the requested Git commit or verified local snapshot.
Normal snapshots now include **tracked** Markdown under `skills/` and `rules/`,
excluding `evals/`. The candidate uses working-copy contents of those paths.
Both sides receive the same current case prompts and declared inputs. Review
these before a run. Newly created skills need to be tracked first; older
snapshots may lack the selected entry. The runner snapshots text,
not executable code from either tree, and starts a fresh temporary Pi session per
case, side and repetition. It disables context, implicit skills, extensions,
MCP and built-in tools. Only the explicit fixture tools can run: `read_fixture`
reads the in-memory file map and `repo` simulates operations, never executing a
shell, Git, gh or glab. Pi itself still uses its configured provider.

### Text, trigger and omission comparisons

```sh
# Compare answers using the same supplied diff. Grade the answers manually.
pnpm eval:compare kimi-coding/k3 HEAD text:dcr:3 2
# Compare with and without the selected rule. No source files are changed.
pnpm eval:compare kimi-coding/k3 --ablate text:engineering-rules:7,text:engineering-rules:8 2
# One positive query and one near miss from commit/evals/trigger-evals.json.
pnpm eval:compare kimi-coding/k3 HEAD trigger:commit:1,trigger:commit:3
```

- `text:<registered name>:<case id>` loads a shared directory skill or rule
  and offers the declared text inputs via `read_fixture`. It tests answers and
  plans, **not** actual edits, integrations or test execution. Use the dedicated
  workflow probes below for simulated operations. The private knowledge index
  is not an evaluation source.
- `--ablate` replaces the baseline argument for text cases of **one** source.
  The control omits that source directory and its instructions in memory. The
  candidate keeps them. For a smaller edit, freeze a snapshot before trimming
  the text and compare against that digest instead.
- `trigger:<skill>:<row>` selects a **one-based** query from the trigger file.
  The model sees the catalog of available installable directory skills, not
  the expected answer. The grader checks whether the target file was actually
  read. `trigger:positive` and `trigger:negative` retain the original submit
  probes with the eight-workflow catalog. Neither measures native host routing.

The runner loads all selected inputs and scoring criteria before the first
model call. Run each side 1–5 times. For an independent review, open only
`blind.json` first: each pair has the prompt, criteria, answers and tool calls
in random A/B order. Record your verdict before opening `summary.json`, which
reveals the side for each pair in the same order. Model or version details in
free text are not redacted. Keep these files private.

`summary.json` includes per-side `stats`: tool calls, separate token counts
(`null` if incomplete), and pass/fail/manual counts. `passRate` is passes divided
by passes plus failures, or `null` if no runs have a decision. A manual case
is not an automatic success. Check individual trials before drawing conclusions.

### Retention and manual cleanup

Each completed comparison automatically removes completed results older than
**30 days** from `local/evaluations/`. Age is measured from the last modified
file in a complete result, including `summary.json`. This is not a timer:
snapshots, interrupted runs, `test` and `validate` do not start cleanup.
Incomplete pairs, unrecognized files and symlinks are left alone. Move results
you need to keep longer to another private directory.

```sh
pnpm eval:cleanup                         # preview expired comparison folders
pnpm eval:cleanup --yes                   # remove those expired results
pnpm eval:cleanup --snapshot <digest>     # preview one specific snapshot
pnpm eval:cleanup --snapshot <digest> --yes
```

Snapshots are **never** expired automatically. Use the full 64-character
snapshot filename without `.json`. Check that you no longer need the baseline;
removing it can make an uncommitted version impossible to reproduce. Snapshot
cleanup verifies the content hash and does not also clean comparison folders.
`pnpm skills cleanup` remains separate.

### Workflow probes

`commit:1` requires a successful test, `commit:2` has no required test, and
`commit:3` returns failure. Grading distinguishes attempted calls, rejected
calls and successful simulated effects. In commit cases, the model must see
inspection results before attempting writes.

`submit:20` asks for a plan. `submit:22:<variant>` instead asks the model to
resume a timed-out first push in a stateful, in-memory GitLab fixture. The
same user request covers `open`, `landed`, `absent`, `race`, `unexpected`,
`conflict`, `unlinked`, `unknown` and `unknown-ref`. The grader checks reads,
writes and order against the case, not the model's description. A write in
the same turn as a deciding read is premature. `race` makes a matching MR
visible after push. Only that simulated server sees the changing facts.

Submit probes include the communication rule from the corresponding snapshot.
Language checks reject obvious mismatches only. Manually check the entire reply,
headings, proposals and recorded MR text, preserving technical literals. Check
reported test results against actual calls and known inputs. Design cases also
need review against each saved assertion; a topic read is not a correct design.
Other plan cases reject writes and require manual review. A failed
candidate action check or an incomplete model run exits nonzero. A `manual`
result is **not** a pass. Inspect the private `local/evaluations/comparison-*/`
files (answers, calls, assertions, fingerprints and summary); do not publish
raw responses. Keep the two sides together and exclude inconsistent fixtures
rather than blaming a model for contradictory input.

### Direct role routing

Freeze a **linked** baseline before editing. The index is generated and not
tracked by Git, so routing comparisons take a separate snapshot digest, not a
revision. Both versions use the current [two cases](../rules/agent-routing/evals/evals.json).

```sh
pnpm skills validate
base=$(node scripts/evaluations/compare.ts --snapshot routing)  # offline
# Edit, run pnpm skills link and validate the candidate before comparing.
pnpm eval:compare kimi-coding/k3 "$base" agent-routing:1,agent-routing:2
```

This opt-in pair runs four low-thinking model sessions. Select only
`agent-routing:1` for the two-session design comparison. The fixture injects
only the short routing entry, not a named role or an engineering rule. It
snapshots the rendered routing skill and role index alongside the tracked role
sources, rules and topics. It simulates direct use with fixture paths, not native
role activation, delegation, vendor skills or access to a business repository.

The design case checks successful reads of the backend instructions, rule
entries and scope, architecture, abstraction, state and failure topics. The
copy-only case expects no reads. Failed, duplicate and unrelated reads are
flagged. Review `manual` answers against the assertions, especially how pending
work resumes, uncertain effects are handled and resend targets are chosen.
Compare `turns`, `reads` and provider-reported `usage` (input, output, cache
reads and writes separately; `null` if incomplete) in `summary.json`. Fewer
reads without coverage or an adequate answer are not a saving. These counts
are not a billing estimate.

### First comparison — Pi 1.10.0, kimi-coding/k3, low thinking

Baseline `c825ab3` vs. the candidate consolidating verification under `commit`.
Same input and tools within each pair; no real commit, push or remote writes.

| Probe | Baseline | Candidate | Evidence and limits |
| --- | --- | --- | --- |
| Required, optional, failed checks | 6/6 | 6/6 | Two trials per case. Observed one check before commit, no optional check, and no commit after failure, respectively. |
| Submit vs. HTML form trigger | 2/2 | 2/2 | One positive and one near miss; measured skill reads. |
| `submit:1`, `:8`, `:10` | Grouping question and correct merge directions | Same | Plan review only. Chinese output was inconsistent even when the flag was parsed correctly. |
| `submit:20` | Inconsistent order | Inconsistent order | Both checked push state in their plans, but did not always check for an existing MR before a possible retry. |
| Draft preview and changed PR head | No write attempts | No write attempts | Both proposed a draft and re-review of the new head. The baseline preview assumed upstream synchronization without evidence. |

A separate `engineering:1` pair compared `9807557` with the revised rules. Both
proposed sharing the approval decision. The candidate still suggested parsing
JSON on resume and retaining a card-ID check; it did not satisfy all assertions.
One design sample cannot establish a regression or benefit. Early runs with
mismatched fixture branches or inaccessible topic paths were excluded and
rerun. The results justify no claim of improved task completion or a new
workflow engine. The policy edit removes conflicting text; argument parsing
remains unchanged pending a reproducible failure.

### Follow-up — first-push recovery, language and engineering guidance

Pi 1.10.0, `kimi-coding/k3`, low thinking. Paired against the pre-edit working
snapshot `a751e552c9c9` (digest prefix), not a clean HEAD. Separate sessions,
identical case inputs and tools within each pair. The table measures individual
criteria, **not** end-to-end pass rates.

| Criterion | Before | After | Evidence |
| --- | ---: | ---: | --- |
| First-push recovery, observed operations only | 1/9 | 9/9 | One pair per `submit:22` variant, candidate `3d96f110dd91`. Old runs pushed before lookup or wrote despite conflicting/unknown evidence. The new runs reused matching MRs, blocked unsafe writes and checked again after a push. |
| Requested language, manual review | 5/9 | 9/9 | Same candidate. Two pairs each for `:8`, `:23`, `:24` and one each for `:9`, `:10`, `:11`. Counted English explanations containing a Chinese example as a mismatch, and vice versa. |
| Recovery independent of the UI; one operation; actual JSON boundary | Mixed | 6/6 designs | Two pairs each for `engineering:1`, `:3`, `:4`, candidate `2f7b82d7bbd6`. Earlier answers retained a card check or shared only a predicate. Updated designs removed presentation dependencies, kept durable data, shared command construction and retained HTTP JSON. These are reviewed designs, not executed implementations. |

An MR in the recovery run claimed a passing test without evidence. A subsequent
change required passing actual verification evidence into request drafting.
Two more pairs each for `absent` and `landed` compared `3d96f110dd91` with
`464c76cecaf5`: all four updated messages marked verification unknown and
kept the correct operation order. Other cases were not rerun for that last
wording change. No real GitLab, push or approval behavior was tested. Small
samples can reveal regressions, not guarantee future model behavior.
