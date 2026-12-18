# Measure comparable work

1. Define the metric and its boundary before running. For example, time an
   export from the request until the last byte is consumed, not just queue
   acceptance. Specify units, dataset, concurrency, cache state and what counts
   as a correct completion. Use a monotonic clock for elapsed time.
2. Inspect the benchmark. Confirm it runs the intended build, awaits asynchronous
   work, consumes lazy output and checks results against an independent expectation.
   Count attempts, correct completions, errors, retries and timeouts. A fast error,
   empty response or truncated export is not a speedup.
3. Capture the old behavior before editing. Compare equivalent workloads on the
   same resources and comparable production-like builds. Hold inputs, settings,
   warm-up and initial state constant unless they are the variable under test.
   Use separate cold and warm runs. Reset mutable test data between trials.
4. Alternate variants to reduce drift. For a meaningful comparison start with
   five independent runs per side when feasible. Report the median and range
   of the run metric. A quick single observation is a sample, not a verdict.
   A latency percentile needs enough individual requests per window; do not
   infer p95 from a few run averages. Keep profiling separate from timing.
5. Check whether the load generator, resource quotas or another workload capped
   the result. Compare time saved with the original cost on the critical path.
   If a serial step took 20 ms of 200 ms, removing it alone cannot save 100 ms.
   Explain unexpected results before relying on them.

For elapsed time, relative reduction is `(before - after) / before`; for
throughput, relative increase is `(after - before) / before`. Use a positive
baseline, or report only the absolute change. Do not equate either with a
speedup factor. If variability can explain the observed gap, report no clear
winner. If work, correctness or conditions differ, call the comparison
inconclusive and name what must be rerun.
