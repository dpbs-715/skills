---
name: performance
description: "Use for /performance, $performance, or requests to diagnose or improve software speed, latency, throughput, jank, CPU, memory, or slow SQL; compare benchmarks or analyze performance traces and profiles. Not for routine development, general cleanup, unrelated traces or non-software performance."
---

# Performance

Identify the operation the user cares about, the symptom or target, and the
work that must still complete correctly. Use the user's workload and constraints.
For a bare invocation with no clear target, ask what to measure or diagnose.

## Choose the work

Read only the references needed for the request. Combine them when the task
crosses stages, not as a mandatory sequence.

| Request | Reference |
| --- | --- |
| Measure a baseline, compare variants or check a claimed speedup | [Benchmark](references/benchmark.md) |
| Improve a slow path, query or interaction | [Optimization](references/optimization.md) and [Benchmark](references/benchmark.md) |
| Diagnose a live symptom such as CPU saturation, memory growth or stalls | [Runtime](references/runtime.md) |
| Explain an existing profile, query plan, trace or heap snapshot | [Trace](references/trace.md) |
| Explicitly iterate toward a measured target | [Hillclimb](references/hillclimb.md), [Optimization](references/optimization.md) and [Benchmark](references/benchmark.md) |

## Scope and evidence

- Diagnosis and comparison do not authorize a fix. Respect offline, plan-only,
  no-write and supplied-evidence-only requests. Prefer existing evidence and
  safe local fixtures. Never infer permission to run a production load test.
- Reuse `investigate` for code paths and decision history when needed. Apply
  `problem-solving-rules` to suspected causes and `engineering-rules` to code
  changes. Use the relevant frontend or backend role through `agent-routing`.
- For requested SSH work follow `server-ops`. Use `psql` only when explicitly
  requested and bound to the target. An available tool is not authorization.
  Do not send private profiles, queries or payloads to external analyzers.
- If a run is unavailable, give the strongest supported diagnosis or proposed
  change and the missing check. Never invent timings, gains or completed tests.

Lead with the result in the user's language. Explain the limiting factor or
remaining uncertainty. For measurements include the workload, method, units,
run count, variation, correctness checks and relevant evidence. Distinguish
observed results from estimates and local gains from end-to-end improvements.
