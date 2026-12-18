# Swarm: parallel coverage

- Establish the full requested scope from the available inventory. Divide it
  into named slices with explicit boundaries. Assign shared dependencies and
  cross-slice interactions to an owner so they do not fall between modules.
  A worker can take several slices; more slices need not mean more workers.
- Use the same target revision, check and definition of done across slices.
  Ask workers to return the actual items checked, evidence, issues and omissions.
  For edits, assign disjoint outputs and reconcile them before verification.
- The lead compares the returned coverage with the original inventory. Count
  each item once. Merge duplicate findings by cause while retaining each affected
  location. Verify critical claims, especially at boundaries.
- Distinguish checked with no findings, checked with issues, and not fully
  checked. Name missing slices, stale results and blockers. If the inventory
  itself is uncertain, report that rather than claiming complete coverage.
