# Improve the limiting step

- Reproduce the reported workload and measure the baseline using the benchmark
  guidance. Trace a representative operation from entry to observable completion.
  Separate queueing, I/O, computation and rendering. Do not sum overlapping spans.
- Identify a specific mechanism and the observation that could disprove it.
  Check a plausible alternative before editing. Source alone can support a
  hypothesis, not a measured bottleneck. If the user requests changes without
  a runnable baseline, explain the evidence gap and leave the gain unquantified.
- Prefer eliminating unnecessary work and repeated calls before adding caches,
  concurrency or infrastructure. Make the smallest authorized change. Keep
  result semantics, permissions, ordering and side effects intact.

## Pick checks that match the path

- **API or job:** correlate one request or job across services. Count downstream
  calls and pool waits per operation. Check whether work grew with input size.
  Moving work past an acknowledgment may reduce response time without speeding
  up completion. Check backlog, failures and duplicate effects.
- **SQL:** distinguish one slow query from many small ones. Compare representative
  parameters, data distribution, plans, row counts, repeated loops, disk spill
  and lock waits. Check how a rewrite handles duplicates, NULLs, permissions and
  pagination. Estimated cost is not milliseconds. `EXPLAIN ANALYZE` executes the
  statement; do not run it on a write for diagnosis or assume rollback removes
  all effects. Use a supplied plan or an authorized safe environment.
- **UI:** follow the same interaction on the same device profile and build.
  Distinguish network delay, main-thread work, layout, paint and frame delivery.
  Check the final visible state, not just a handler returning or a spinner starting.

Rerun the same workload and relevant behavior tests. Check errors, resource use
and tail latency for regressions. If an experiment fails, remove only your own
unsupported edits. Preserve unrelated work. Report the change, observed delta,
remaining bottleneck and any unverified user-facing effect.
