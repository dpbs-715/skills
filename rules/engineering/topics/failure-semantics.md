# Failure Semantics

## Writes And Retries

- Trace where the effect can occur and what confirms it. Distinguish a skipped operation, a confirmed failure without a change, a confirmed change and an uncertain result when they lead to different actions. A timeout or failed verification after dispatch can leave the result unknown.
- Carry those distinctions through the return value, any durable record and the caller's next decision. Keep reasons separate from outcomes. If only some steps succeeded, preserve which ones completed so recovery can resume safely.
- Before repeating a possibly completed write, reconcile against the authoritative state or use a verified idempotency guarantee with the same operation identity. If neither is available, expose the uncertainty and a way to check it. Avoid automatic replay.
- Test failures on both sides of the write. Simulate a successful effect followed by a failed confirmation and check the recorded outcome and the number of effects after recovery.

## Background Work And Fallbacks

- Define what readiness promises. Distinguish live service, degraded operation and unavailability when callers depend on that difference. A successful snapshot alone cannot establish that a subscription is active.
- Make a material fallback observable to the caller. Tell users when the data they rely on may be stale. Give operators enough safe diagnostic context to investigate. Keep harmless, expected interruptions quiet.
- Identify how normal service resumes. Exercise setup failure, loss of service, fallback failure and recovery as applicable. Check that recovery restores the promised behavior without duplicate listeners or effects.
