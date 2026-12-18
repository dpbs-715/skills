# Diagnose a live symptom

Match the affected instance, build, process or container, time window and load.
Start with existing metrics and logs. Compare a symptomatic window with a
healthy one at similar traffic, or compare repeated idle and active periods.
Record the units and whether a counter is cumulative, a rate or a snapshot.

| Symptom | Discriminating observations |
| --- | --- |
| High CPU | Compare per-thread CPU against available cores and container quotas. Check throttling, request rate and idle activity. Sample stacks to attribute work, not just the busiest process. |
| Growing memory | Separate resident memory, managed heap, native buffers and caches. Repeat a fixed action and return to the same idle state. Look for rising retained memory after comparable collection cycles and identify what holds it. |
| Slow responses with low CPU | Inspect queue depth, pool saturation, lock waits, storage and dependency spans. Check retries and timeouts; idle CPU alone does not implicate the database. |
| UI stalls | Correlate slow frames with input, long tasks, layout, paint, garbage collection and network activity. Check for timers or subscriptions still active after teardown. |

Use the least intrusive observation that distinguishes the hypotheses. Bound
capture duration, resource impact and output. Heap dumps may pause a process,
consume disk and expose secrets. Do not attach invasive profilers, change live
settings, restart services, or generate production traffic under inspection-only
authority. If more access is required, explain exactly what is missing.

Link the observed signal to a process, stack or wait and then to the responsible
source. State what is confirmed, which alternatives remain and the next check.
An elevated metric or a single memory snapshot does not prove a cause.
