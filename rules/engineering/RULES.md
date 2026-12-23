# Engineering Rules

## Read before drafting

**Design, scope or implementation decision?** Read [Build What's Needed](topics/build-what-is-needed.md), even for a short answer, a small fix or a request to start coding. Include requirements, removal, process improvements, optimization and automation. Identify the goal, what to omit or reuse and the smallest useful change. Keep this brief; no extra report or approval step.

For project behavior or architecture, apply [knowledge-rules](../../generated/knowledge-rules/SKILL.md) before choosing an approach. Reuse scoped lookups already made for this task.

**Match the behavior, not just the task label.** Read all matching topic bodies below together with the scope topic when applicable. Reuse loaded bodies, not just indexes. Before answering or editing, check that each match was actually read. Skip unrelated topics.

| When the work involves… | Read |
| --- | --- |
| Service or module design, cross-module changes, changes to shared function or component behavior, high-risk business logic, refactors, migrations, architecture or impact checks, API endpoints or inputs (even reviewing one optional parameter) | [Architecture](topics/architecture.md) |
| Multiple entry points or variants, even changing one caller; patterns, ports or adapters | [Abstraction](topics/abstraction.md) |
| Background jobs, state ownership, transitions, ordering, restore/replay, complex configuration or shared fields and their values, writers or readers | [State modeling](topics/state-modeling.md) |
| Writes that can fail or need verification, external effects, error handling, retries, recovery, subscriptions or fallbacks | [Failure semantics](topics/failure-semantics.md) |
| Copying, enrichment, normalization, model conversion, preserving fields or projecting data across boundaries | [Data transformation](topics/data-transformation.md) |
| Writing local helpers, using lower-level APIs for common tasks, shared services, infrastructure or UI primitives, duplicate engines, cross-language contracts or excluding diagnostics from releases | [Shared foundations](topics/shared-foundations.md) |
| Table design, creation or schema migrations | [Database schema](topics/database-schema.md) |
| Imports, layout, splitting files, entry points, module roots, orchestrators or large UI containers; adding flows, commands, handlers, dispatch branches, catalog, copy or config entries | [File organization](topics/file-organization.md) |
| Coherence, one entry point or matching existing patterns | [Consistency](topics/consistency.md) |
| Naming, signatures, comments or readability | [Naming and comments](topics/naming-and-comments.md) |
| Magic values | [Magic values](topics/magic-values.md) |
| Replacing mock or static data with real API fields | [API integration](topics/api-integration.md) |
| Branch names or repository workflow preferences | [Git conventions](topics/git-conventions.md) |

For example, designing a background service with multiple triggers and external writes needs scope, architecture, abstraction, state and failure guidance together. A wording correction alone needs none of these.

Only for a new product, MVP or major feature with uncertain demand, value or adoption, also apply [Before You Build](../../generated/before-you-build/SKILL.md) directly or with a product manager. Keep established requirements. Investigate technical unknowns through code, data and contracts first.

## Tests and bug fixes

Test observable results and side effects, not private calls. Tests should catch broken behavior and survive refactors that preserve it. Never weaken an assertion to hide a bug.

For every bug fix:

1. Reuse a test that reproduces the bug or add a focused unit test, even if it is the project's first. If the bug only appears across components, test the smallest interaction that exposes it.
2. Run the test before changing the implementation. If it passes or fails for an unrelated reason, check the reproduction first.
3. Once it fails for the reported reason, fix the bug and rerun the same test to confirm it passes. Keep it as a regression test. If either run is blocked, say which one and why.

## Apply and verify

Trace one operation across its callers and recovery. Reuse one owner for command construction and eligibility; identify who performs the effect. On restart without a UI or transport, what durable identity and state remain? Remove view identity checks even in loaders. Internal callers use typed results; keep wire formats for external clients. Verify both paths.

For background work, explain how pending work resumes and what prevents duplicate effects. Lost confirmation is not proof of failure; do not blindly retry. For a new run, say whether inputs and targets are frozen or resolved again.

For refactors, migrations or new decisions, state or abstractions, compare where one concrete rule changes before and after. Check for duplicate decisions, invalid states, dependencies and lost safeguards. Support simplification claims with an example and disclose incomplete migrations.

After verifying implementation, apply the same knowledge rules to the final changes once before finishing. Include moved or removed references. A review alone stays read-only.
