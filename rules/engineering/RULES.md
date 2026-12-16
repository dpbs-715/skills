# Engineering Rules

## Start With Scope

Before defining requirements, adding capability, or choosing an implementation, identify the user's intended outcome, what can be omitted or reused, and the smallest useful change. Keeping a change small does not mean appending new independent responsibilities to an already large file or function. Use confirmed goals, constraints, and acceptance criteria; keep this check brief and apply it to small fixes without adding a report or approval step.

Read and apply [Build What's Needed](topics/build-what-is-needed.md) for these decisions, including when the user says to start development. Reading this index alone does not apply the topic rules.

For a new product, MVP, or major feature with uncertain demand, value, or adoption, also read and apply [Before You Build](../../skills/before-you-build/SKILL.md). The lead agent can load it directly by this path; delegation to a product manager is optional. If the need and acceptance criteria are already established, proceed with the scope check. If only technical feasibility, field meaning, or interface availability is uncertain, inspect the existing code, data, and contracts first.

## Design Before Coding

Read the [topics](#topics) that match the behavior. Trace one operation through every entry point, including recovery. Identify who constructs it, who decides whether it may run, and who performs the effect. Reuse the existing owner.

For shared workflows, trace a restart with no UI or transport adapter present. Name the durable identity and state that still exist. Remove checks based on view identity entirely, including from loaders. Internal callers consume the operation's typed result directly; only real external clients need a wire format. Verify both the adapter-free path and the external contract.

## Check The Result

For a refactor, migration or change that adds a decision, state or abstraction, revisit the affected paths before finishing. Pick a concrete rule and compare where it would need to change before and after. Check which duplicate decisions, invalid state combinations or dependencies the change eliminated and which new ones it introduced. Verify the behavior and safeguards that must remain. Keep this check local and brief. When claiming a simplification, give one concrete example and disclose any unfinished migration.

## Topics

- Read [topics/abstraction.md](topics/abstraction.md) for flows with multiple entry points or variants, even when changing just one caller of a shared command. Also apply it to abstractions, design patterns, ports and adapters.
- Read [topics/architecture.md](topics/architecture.md) for refactoring, module design, cross-module changes, migrations, impact analysis and architecture checks. Include API endpoint and input changes or reviews, even one optional controller parameter.
- Database table design, creation, or schema migrations: read [topics/database-schema.md](topics/database-schema.md).
- Data copying, enrichment, normalization, model conversion, field preservation, or boundary projection: read [topics/data-transformation.md](topics/data-transformation.md).
- Read [topics/state-modeling.md](topics/state-modeling.md) for complex state or configuration, ownership, lifecycle transitions, asynchronous ordering, restoring saved state or replaying events.
- Read [topics/failure-semantics.md](topics/failure-semantics.md) when a write can fail or need verification, or when changing error handling, retries, recovery, subscriptions or fallback behavior.
- Naming, function signatures, comments, or code readability: read [topics/naming-and-comments.md](topics/naming-and-comments.md).
- Git branch naming or repository workflow preferences: read [topics/git-conventions.md](topics/git-conventions.md).
- Read [topics/file-organization.md](topics/file-organization.md) when defining a shared field or changing its allowed values, writers, or readers. Also read it when choosing or reviewing import paths, organizing directories, splitting files, or modifying entry points, module roots, orchestrators, or large UI containers. Apply it when adding sub-flows, commands, handlers, tool or dispatch branches, or catalog, copy, or config entries to an existing module or large file.
- Magic values: read [topics/magic-values.md](topics/magic-values.md).
- Requirements and scope decisions, deciding what to build or remove, process improvement, performance optimization, or automation: read [topics/build-what-is-needed.md](topics/build-what-is-needed.md).
- Consistency, coherence, single entry points, or matching existing patterns: read [topics/consistency.md](topics/consistency.md).
- When adding shared infrastructure or UI primitives, resolving duplicated foundations, retiring parallel engines, verifying cross-language wire contracts, or excluding smoke and diagnostic harnesses from release builds, read [topics/shared-foundations.md](topics/shared-foundations.md).
- Replacing mock/static data with real API fields: read [topics/api-integration.md](topics/api-integration.md).
