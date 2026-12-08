---
name: no-prose
description: Run Lauren Tan's no-prose workflow to audit instructions for coding agents, move enforceable rules into checks, and evaluate what text to keep. Use when the caller explicitly invokes no-prose.
disable-model-invocation: true
---

# No Prose

Follow the [original no-prose workflow](references/pstack/skills/no-prose/workflow.md) for the repository or paths the caller names. For an explicitly read-only audit, stop after inventorying, classifying, and reporting the findings.

Use the [structure principle](references/pstack/skills/principle-encode-lessons-in-structure/principle.md) when converting rules into checks. For blind comparisons, follow the [Eval playbook](references/pstack/skills/poteto-mode/playbooks/eval.md), including [Arena's fan-out and judging guidance](references/pstack/skills/arena/arena.md#phase-b-fan-out) and [poteto-mode's subagent guidance](references/pstack/skills/poteto-mode/poteto-mode.md#subagents). Use the host's available tools and report any evaluation prerequisites that could not be met.

The references preserve Lauren Tan's files from [pstack at `9135d66d6642`](https://github.com/cursor/plugins/tree/9135d66d66425d718013ad0d465b1b52a238eafc/pstack) under its [MIT license](references/pstack/LICENSE).
