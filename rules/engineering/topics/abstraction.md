# Abstraction

Introduce an abstraction when you can name the decision it centralizes, the variation it isolates or the dependency callers can stop knowing about. Check the resulting call sites. If callers still repeat the same branching or supply a whole workflow context for a small rule, reconsider the boundary.

- Use domain names for stable roles, strategies and actions. Keep a simple procedure together when extra indirection hides the logic.
- Resolve shared context such as roots, base paths and configuration from one fixed anchor.

## Workflow Responsibilities

- Trace other callers of the same operation, including alternate views, automation and recovery. Share equivalent command construction and decisions at their nearest common owner. Keep genuine differences such as input collection, authorization context and presentation explicit.
- Check the boundaries with two changes. Adding a variant that uses the same operation should only affect its own behavior and wiring. Changing how an entry point responds should be independent of the business operation.
- Return a domain result that carries the facts callers need. Encode it as tool output, JSON or display text at the relevant adapter. Internal callers should use the result directly. Parse external protocols once at their boundary.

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
