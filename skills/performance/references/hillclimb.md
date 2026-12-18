# Iterate toward a target

Use only for an explicit iterative optimization request. A single slow query,
a comparison or a target mentioned in a diagnosis is not a request to loop.

1. Set the workload, metric, direction, target, time or attempt budget and
   non-negotiable correctness and resource limits. Use the user's constraints;
   resolve missing material limits before an extended run.
2. Establish the baseline and verify the benchmark can distinguish different
   workloads. Freeze the measurement method and regression checks. If the
   baseline already meets the goal, confirm it and stop.
3. Per attempt, name one hypothesis and the expected signal. Make one isolated
   change, measure against the last accepted version and check correctness.
   Record the hypothesis, change, before/after, variation, checks and decision
   in concise task notes. Keep a gain only if it exceeds noise and all guards
   hold. Undo only your own rejected experiment before trying another.
4. Stop at a confirmed target, exhausted budget, blocked check or lack of a
   worthwhile next hypothesis. Revisit shared assumptions after repeated
   failures. Never relax the target, reduce the work or suppress errors to win.
   If the harness was flawed, invalidate affected trials and re-establish the
   baseline before drawing conclusions.

Compare the final version with the original on the frozen workload. Report
accepted changes, rejected attempts, remaining gap and stop reason. Iteration
does not authorize commits, pushes, deployment or background monitoring.
