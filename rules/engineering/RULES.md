# Engineering Rules

## Start With Scope

Before defining requirements, adding capability, or choosing an implementation, identify the user's intended outcome, what can be omitted or reused, and the smallest useful change. Keeping a change small does not mean appending new independent responsibilities to an already large file or function. Use confirmed goals, constraints, and acceptance criteria; keep this check brief and apply it to small fixes without adding a report or approval step.

Read and apply [Build What's Needed](topics/build-what-is-needed.md) for these decisions, including when the user says to start development. Reading this index alone does not apply the topic rules.

For a new product, MVP, or major feature with uncertain demand, value, or adoption, also read and apply [Before You Build](../../skills/before-you-build/SKILL.md). The lead agent can load it directly by this path; delegation to a product manager is optional. If the need and acceptance criteria are already established, proceed with the scope check. If only technical feasibility, field meaning, or interface availability is uncertain, inspect the existing code, data, and contracts first.

## Load Matching Topics

After confirming scope, read and apply every [topic](#topics) that matches the work before making design decisions.

## Design Before Coding

Before writing or changing code, start from the requested behavior and the existing architecture. Trace the affected flow or outline a new one from its entry points to its outcomes. Decide which parts own the business rules and side effects, how data passes between them, and which existing contracts need to be preserved. Use a brief check for a local fix and work through the affected boundaries in more detail for new flows or changes in ownership.

## Topics

- Read [topics/abstraction.md](topics/abstraction.md) when designing a flow with multiple business variants or entry points, adding either to an existing flow, or consolidating flows. Also read it when working with abstraction, design patterns, ports, or platform adapters.
- Adding, extending, or reviewing API endpoints and their inputs (including adding one optional parameter to an existing controller), module design, cross-module changes, feature impact analysis, or architecture migration/checks: read [topics/architecture.md](topics/architecture.md).
- Database table design, creation, or schema migrations: read [topics/database-schema.md](topics/database-schema.md).
- Data copying, enrichment, normalization, model conversion, field preservation, or boundary projection: read [topics/data-transformation.md](topics/data-transformation.md).
- Complex state/config modeling, state ownership, or asynchronous ordering and recovery: read [topics/state-modeling.md](topics/state-modeling.md).
- Naming, function signatures, comments, or code readability: read [topics/naming-and-comments.md](topics/naming-and-comments.md).
- Git branch naming or repository workflow preferences: read [topics/git-conventions.md](topics/git-conventions.md).
- Read [topics/file-organization.md](topics/file-organization.md) when defining a shared field or changing its allowed values, writers, or readers. Also read it when choosing or reviewing import paths, organizing directories, splitting files, or modifying entry points, module roots, orchestrators, or large UI containers. Apply it when adding sub-flows, commands, handlers, tool or dispatch branches, or catalog, copy, or config entries to an existing module or large file.
- Magic values: read [topics/magic-values.md](topics/magic-values.md).
- Requirements and scope decisions, deciding what to build or remove, process improvement, performance optimization, or automation: read [topics/build-what-is-needed.md](topics/build-what-is-needed.md).
- Consistency, coherence, single entry points, or matching existing patterns: read [topics/consistency.md](topics/consistency.md).
- When adding shared infrastructure or UI primitives, resolving duplicated foundations, retiring parallel engines, verifying cross-language wire contracts, or excluding smoke and diagnostic harnesses from release builds, read [topics/shared-foundations.md](topics/shared-foundations.md).
- Replacing mock/static data with real API fields: read [topics/api-integration.md](topics/api-integration.md).
