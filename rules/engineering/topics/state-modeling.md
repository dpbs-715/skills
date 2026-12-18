# State Modeling

Choose the representation after understanding the state relationship.

## Ownership And Transitions

- Keep each state owner responsible for one cohesive domain.
- Keep source state minimal and derive views from it instead of synchronizing duplicate representations.
- Model mutually exclusive states with one discriminator rather than several booleans that can contradict each other.
- For a lifecycle with restricted transitions, expose readonly state and enforce the allowed source state, event and required data in the owning action or type. Cover forbidden transitions, including late events after completion. Make intentional retry or reopening explicit. A simple switch needs no state machine framework.
- Split state owners when their data, transitions, and consumers form independent responsibilities.
- Name the authoritative owner that accepts writes for each business fact. Other layers send commands or read projections rather than independently accepting the same mutation.
- Distinguish local drafts and optimistic views from accepted business state. Define how confirmation or rejection reconciles them without creating a second authoritative queue or cache.

## Shared Fields

- When designing or reorganizing a flow, trace shared fields through results, storage and logs. When defining a field or changing its values, writers or readers, follow each value from its source (including literals, constants and enums) to its consumers.
- Define fixed value sets once in the owning domain. Preserve existing response, storage and log values when consolidating definitions.
- Distinguish the operation outcome, recorded status and reason. If a reason determines the status, define the mapping once with the reasons.

## Restoring State

- Distinguish business identity from presentation identity. A saved record key can select the work. A view key only locates something to display: neither restore nor the action should take it, validate it, or use it to look up the record. Test with the view absent and with its key changed.
- One restore boundary reconstructs the complete record. Translate only known legacy differences; a renamed field does not imply other fields are missing. Preserve saved values. For genuinely missing facts use a documented default, retrieve them or report that recovery is blocked. Callers must not patch partial results.
- Round-trip current and legacy records with the presentation removed. Compare the next allowed actions and effects. Recheck live preconditions when acting, including a permission or resource version that changed since the save.

## Asynchronous Ordering And Recovery

For changes involving concurrent writes, retries, streaming, or remote synchronization, make the relevant time semantics explicit:

- Identify when a command is accepted, when it completes, and which owner determines ordering.
- For an order-sensitive business rule, trace a normal sequence and a competing one. When tracing a check followed by a write, consider what another caller can do between them unless the implementation guarantees they are atomic. For example, two buyers can both see the last unit available before either reserves it. Check that only one reservation succeeds, not just that the final stock reads zero.
- Test the risky order with controlled events rather than sleeps. Check the invariant at each boundary where it must hold, including observable effects that a later state update cannot undo.
- If a command returns an immediate acknowledgement (ACK), keep the initiating interaction pending until an event or snapshot confirms the requested transition. Release it on confirmation or explicit failure so a second submission cannot slip through after acceptance.
- For background work, trace a crash after acceptance but before dispatch. Identify the durable pending record, how a worker finds and claims it after restart, and how interrupted work is distinguished from work that never started.
- Where delivery can repeat, define the deduplication identity and the effects a retry may repeat. For an intentional rerun, specify which inputs and targets use the original snapshot and which are resolved again. Recheck current permissions.
- Define how cancellation, replacement, or a newer revision prevents late results from overwriting current state.
- For reconnect or replay, identify the authoritative recovery source and how snapshots and subsequent events fit together. Shared state ownership does not imply identical delivery guarantees for every client.
- Use an event sequence or small diagram when ordering is hard to explain. Resolve synchronization through explicit transitions or acknowledgements rather than arbitrary delays.

## Bit Flags

Use when multiple states can exist together and be freely composed.

Example: `visible + editable + required`

Avoid when:

- States are mutually exclusive: use enum/tagged union.
- There are only one or two simple switches: use boolean.
- States carry complex data: use objects/structs.

## Naming

- `hasAll`: all requested flags must be present.
- `hasAny`: any requested flag may be present.
- Avoid vague names like `hasState`.
- Do not scatter bitwise operations in business code; wrap them in helpers/domain methods.
