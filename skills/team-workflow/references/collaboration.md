# Collaboration: one deliverable, different responsibilities

- Identify the shared contract and the work each role can own independently.
  Name the input, output and acceptance check at each handoff. Keep shared
  decisions with one owner. A role is not a reason to create a task by itself.
- Build the dependency order before launch. For example, agree the response
  and error fields first, then implement the client and service independently.
  A dependent task waits for the lead to accept its input, not just for its
  predecessor to finish. Block it if the prerequisite is missing or invalid.
- The lead checks that the pieces use the same contract, integrates authorized
  edits and exercises the affected boundary. Report what worked together and
  which paths remain unverified. Separate successful parts do not prove the
  combined result works.
