# Backend Engineering

Apply the checks that match the changed behavior. Follow the target project's conventions and the shared engineering rules for request models, module boundaries, state ownership, and schema design.

## Contracts and Access

- Check [backward compatibility](https://google.aip.dev/180) for omitted fields, nulls, ordering, pagination, status codes, and error identifiers. For a breaking change, identify the affected clients and the order in which they can upgrade. Test a representative old request during the transition.
- Enforce [authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) for the action and the target records on the server. Derive identity and tenant scope from trusted context. Apply the same scope to list results, counts, exports, and bulk operations. Check which fields the caller can read or change.
- Validate inputs at the boundary and enforce business conditions where the state changes. Return safe errors to clients. Log enough context to trace failures without recording credentials or private payloads.

## Transactions and Retries

- Define what must succeed or fail together. Protect that condition under simultaneous requests with a database constraint, conditional write, or the project's locking strategy. A separate existence check can race with another writer.
- For [idempotent retries](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/), define the operation's identity, its scope, and the result a repeat caller should receive. Keep duplicate detection and the write atomic. If the same key arrives with different input, handle the conflict explicitly.
- Trace failures on both sides of a commit. For example, if an order commits and [publishing its event fails](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html), identify how publication resumes without creating another order. Reuse the project's recovery mechanism and verify that consumers tolerate redelivery.

## Data Access and Verification

- Bind query values as parameters. Allow only supported fields and directions for dynamic sorting. Check page limits and stable ordering, and look for queries issued once per row. Base performance changes on representative data or a query plan.
- For migrations, account for existing rows and any overlap between old and new application versions. Verify backfills and constraints before removing an old field. Identify how to recover from an interrupted rollout.
- Choose tests for the risk introduced. Check both the returned result and durable effects. For example, a denied update should leave the record unchanged, and two deliveries of one job should produce the intended effect once. Use an isolated test database when the result depends on database behavior.
