# Abstraction

Introduce an abstraction when you can name the decision it centralizes, the variation it isolates or the dependency callers can stop knowing about. Check the resulting call sites. If callers still repeat the same branching or supply a whole workflow context for a small rule, reconsider the boundary.

- Use domain names for stable roles, strategies and actions. Keep a simple procedure together when extra indirection hides the logic.
- Resolve shared context such as roots, base paths and configuration from one fixed anchor.

## Workflow Responsibilities

- Give alternate views, automation and recovery one operation that builds and validates the command. Sharing a predicate alone still leaves callers responsible for when to check it. Keep genuine differences such as input collection, authorization context and presentation explicit.
- Test the same forbidden action through each entry point. All must reject it without effects. A new entry point should add only wiring and its own response, not another decision.
- An in-process caller invokes the operation directly, not the tool or HTTP handler. It receives the domain result without encoding or parsing it. The adapter decodes external input and encodes the result for its client. Test a real request and response against the existing schema, and the internal path with the adapter disconnected.

## Integration Boundaries

- Extract a feature-local unit when logic owns an external API or observer together with its lifecycle, cleanup, and state normalization.
- Keep entry points focused on composition while the extracted unit owns the cohesive behavior; keep presentation details with their owning component or view.
- Normalize invalid or transient external values once at the boundary and expose semantic, valid values to callers.
- Prefer one boundary guard over defensive checks scattered across every consumer.

## Ports And Adapters

- When business rules and IO need separate ownership, keep rule evaluation pure and pass in the data it needs, including time when it affects decisions.
- Let the application flow decide which effects to request through capability interfaces; let adapters execute filesystem, network, process, and platform operations.
- Assemble concrete implementations at the owning entry point. Calling an injected adapter at runtime does not require importing its implementation into business logic.
- Model real platform differences behind focused capabilities so callers can reuse behavior across environments. Avoid a growing interface that collects unrelated platform operations.
- Introduce these boundaries where they isolate real variation or side effects; keep a simple cohesive flow together when extra interfaces add no value.
