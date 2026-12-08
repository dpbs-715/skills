---
name: no-prose
description: Run Lauren Tan's no-prose workflow to audit instructions for coding agents, move enforceable rules into checks, and evaluate what text to keep. Use when the caller explicitly invokes no-prose.
disable-model-invocation: true
---

# No Prose

Follow the [original no-prose workflow](references/pstack/skills/no-prose/workflow.md) for the repository or paths the caller names. For an explicitly read-only audit, stop after inventorying, classifying, and reporting the findings.

Use the [structure principle](references/pstack/skills/principle-encode-lessons-in-structure/principle.md) when converting rules into checks.

The references preserve Lauren Tan's files from [pstack at `9135d66d6642`](https://github.com/cursor/plugins/tree/9135d66d66425d718013ad0d465b1b52a238eafc/pstack) under its [MIT license](references/pstack/LICENSE).

## Blind Evaluation

Only select models if the audit reaches step 3. Follow the
[Eval playbook](references/pstack/skills/poteto-mode/playbooks/eval.md) for
experimental design and grading. The rules below override the bundled model
presets, model counts, and fallback rules, not blinding or isolation.

1. Shortlist models listed by the runner authorized for this evaluation
   (`pi --list-models` for native Pi). If the runner cannot list models, ask
   for an exact model ID instead of guessing.
2. Before creating trial workspaces or launching runs, ask which model should
   run all conditions. If the rubric needs subjective scoring, also ask how to
   judge: a model from a different vendor than the trial model, blinded human
   review, or probes only. Group missing choices in the host's structured
   question tool (`ask_user_question` in Pi when available), or ask in chat.
   Honor valid choices already given. Let the operator enter a model ID or
   skip the evaluation. Check selected model IDs against the runner's list
   when available before starting.
3. Keep the same trial model and reasoning settings across all conditions,
   with three fresh isolated runs per condition. Pre-register the decision
   rule and grade with automated probes first. Skip the model judge if probes
   alone can decide. Give any judge or human reviewer only blinded artifacts
   and the rubric.
4. If the operator skips or no workable trial model is chosen, do not launch.
   If a launch or run fails, stop and report it without substituting a model
   or runner. Report the models and grading actually used and what was skipped.
   Keep prose that cannot be judged under the pre-registered rule.

## Language

Use `-ch` to respond in Chinese and `-en` to respond in English.

If neither flag is provided, respond in the user's language. Treat these flags
as options, not paths to audit. Keep code symbols, file paths, and commands
unchanged in the response.
