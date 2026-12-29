# Collaboration: one deliverable, different responsibilities

- Keep steps together when they rely on the same context. Split work where
  each role can own a distinct result. At each handoff, name who supplies
  what, who depends on it and how to check it. Give each shared decision
  one owner.
- Build the dependency order before launch. For example, agree the response
  and error fields first, then implement the client and service independently.
  A dependent task waits for the lead to accept its input, not just for its
  predecessor to finish. Block it if the prerequisite is missing or invalid.
- The lead checks that the pieces use the same contract, integrates authorized
  edits and exercises the affected boundary. Report what worked together and
  which paths remain unverified. Separate successful parts do not prove the
  combined result works.
