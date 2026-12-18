# Architecture

Use these decisions for API request design, module design, changes that cross ownership boundaries, and architecture migrations. Scale the analysis to the change; a local edit does not need a full architecture process.

## Trace Behavior Before Changing Boundaries

- Start with the requested behavior and current source. Read the target's public contract, directly relevant dependency contracts, and existing specs/tests; expand into implementations as needed to resolve behavior, owners, or callers.
- Trace each affected user entry through draft/default values, validation, the command that accepts the change, its state owner, and persistence or recovery where relevant.
- Shared UI does not prove shared defaults, state ownership, validation, or commit effects. Verify each affected entry before unifying behavior.
- Before changing a shared function, component or API, trace what its callers rely on, including consumers of serialized data that a symbol search misses. Cite the actual use, not just an import or dependency graph.
- If a contract crosses repositories, use workspace discovery to check only likely consumers. Follow [project-workspaces](../../../generated/project-workspaces/SKILL.md) before reading their code. Report relevant gaps. A dependency does not authorize edits.
- For high-risk logic, state the business invariant in observable terms (for example, one payment must never cause two charges). Identify where it is enforced across all entry points. Trace a case that could break it, such as a retry after a lost response. If [event order matters](state-modeling.md#asynchronous-ordering-and-recovery), check competing sequences. Run a focused local check when safe and inexpensive.
- For ownership or public-contract changes, record the affected boundary, invariants, and representative acceptance cases in the project's existing design/spec format when available. Keep the record proportional to the change.
- Select validation cases from dimensions that can change behavior. Explain omitted high-risk combinations through an invariant or guard rather than enumerating every possible combination.

## Verify A Refactor Or Migration

- Identify the promised improvement and the behavior to preserve. For example, if two entry points should share a policy, trace both to the same decision and check that the policy can be tested without setting up both entry points.
- Before refactoring, check existing coverage. Add focused tests for uncovered business rules before changing the implementation. A purely mechanical move or rename does not require new tests.
- Run the relevant tests before and after the refactor. The same inputs should produce the same results and side effects. Investigate differences rather than changing expectations to match. If either run is blocked, report the gap.
- Report pre-existing bugs separately. Do not silently fix them as part of a refactor.
- Separate independent design changes into steps that can be reviewed, verified and reverted independently. Keep changes together when separating them would break a contract.
- Search for remaining callers, writers and readers of the old representation, including retries, restoration and existing data. Verify each supported path against the new owner. Remove the old decision once migration is complete.
- When older data or clients still need translation, isolate it at the boundary and test an old input. Identify the condition for retiring that translation. If two paths still decide the same rule, report the migration as partial.

## Model API Requests

- Check the whole handler signature and nearby request types before adding or changing inputs, even when adding only one optional field. Bind related business fields (such as list filters and pagination or fields submitted together) to a named request type or schema. Do not extend a group of separate scalar inputs for the same operation or use a persistence entity or untyped map as its request model. Keep independent inputs, such as path IDs, headers, and framework arguments, separate where appropriate.
- Preserve the existing HTTP method, path, input locations, field names, formats, defaults, and behavior for missing, empty, and invalid values when regrouping inputs. For example, in Spring MVC, use `@ModelAttribute` for existing query or form fields and `@RequestBody` when the contract uses a JSON body. A `POST` alone does not determine the binding. Keep request documentation consistent with binding and validation.
- If the same group crosses into a service, reuse or map to a named service input rather than unpacking the request into the same long positional call. Do not introduce a dependency on a web-layer type just to shorten the service signature.
- Before completing implementation or review, check the changed endpoint for remaining groups of scalar inputs. Flag them in review; if compatibility or scope requires leaving them in an implementation, state the specific reason. Do not clean up unrelated endpoints. When regrouping an existing request, verify representative old requests, including omitted optional fields and invalid values, not just compilation.

## Preserve And Check Boundaries

- Reuse the existing command or service path when it owns the behavior. Define the public contract and allowed dependency direction before introducing a new cross-module edge.
- Use existing architecture checks when available. Know whether they resolve package imports, aliases, dynamic imports, and the intended change range; a passing partial check does not establish whole-project compliance.
- Separate observed source behavior, declared architecture, and verified test results. Missing paths or planned tests are evidence gaps, not implemented guarantees.
- Migrate legacy modules within an explicit scope. Distinguish existing violations from new ones, and update an accepted baseline only for an intentional, explained change; never refresh it merely to silence failures.
- Keep enforceable policy in its authoritative configuration and reference it from guidance. Avoid duplicating thresholds and dependency lists across instructions.
