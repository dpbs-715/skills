# File Organization

Split by stable responsibility, not mechanically by line count. Avoid over-splitting small cohesive logic into fragmented files merely for form.

Place by ownership first, reuse second.

## Growth And Split Checkpoints

Use size and mixed responsibilities as mandatory split-evaluation triggers, not mechanical line quotas:

- A production file approaches or exceeds ~500–600 lines.
- A single function, orchestrator, or dispatcher exceeds ~100–120 lines.
- A single UI container mixes state, side effects/subscriptions, and rendering for multiple independent user or business flows.

At a checkpoint, identify the decisions that change independently. Before adding an independent flow, command or handler, extract its responsibility or place it in a focused module and wire it from the existing entry. Keep a cohesive change local when splitting would scatter one rule.

After a split, trace one affected decision. Check whether each extracted unit receives only the data and capabilities it needs and whether its caller still repeats the decision. Moving code while retaining the same shared mutable context may improve navigation. Describe that benefit accurately.

## Thin Entry Points And Module Roots

- Keep application entry points, module roots (such as `main.*`, `mod.*`, `index.*`), and top-level orchestrators thin: limit them to module declarations, dependency wiring, state/route registration, lifecycle setup, and the public contract.
- Move concrete command or route handlers, tool or action dispatch branches, platform-native or FFI adapters, and diagnostic or smoke-test routines into dedicated responsibility modules.
- When an orchestrator or dispatcher handles multiple distinct operations, delegate each branch to a focused handler module or function instead of growing a single multi-hundred-line switch or chain.
- Keep top-level UI containers focused on shell layout and composition; extract independent business flows—along with their local state, listeners, and rendering—into dedicated feature components or controllers.

## Domain-Partitioned Catalogs And Agent-Friendly Layout

- When a centralized catalog or registry (such as localized copy/i18n dictionaries, prompt collections, error tables, or static registries) spans multiple business domains, partition it into domain-scoped modules instead of appending miscellaneous or "additional/remaining" sections to a single file.
- Expose partitioned catalogs through clear top-level domain namespaces; if an individual domain grows large, split it internally into sub-files aggregated by that domain's entry module.
- Give exported symbols, namespaces, and catalog keys distinct, searchable names so full-text search locates definitions and call sites directly without scanning unrelated domains.

## Test And Harness Separation

- Short, focused unit tests may live inline with the production code they verify.
- When an inline test block grows large (roughly over ~150 lines) or consists of diagnostic harnesses, smoke-test flows, or heavy fixtures, move it into a dedicated sibling test or smoke-test file in the same directory so the production file remains focused.

## Placement

- Feature-specific code stays in the feature directory.
- Domain-shared code stays in the domain/module directory.
- Only cross-domain, business-neutral code goes to common/shared.
- Do not promote to common just because two files use it once.
- When a second consumer needs the same critical guarantee, use [shared-foundations.md](shared-foundations.md) to decide what to unify within the owning feature, domain, or shared module.

## Shared Fields

- When designing or reorganizing a flow, trace shared fields in its results, storage, and logs. Apply this check when defining a shared field or changing its allowed values, writers, or readers. Follow each field from where its values are chosen to where they are written and read, including values supplied as literals, constants, or enums.
- Define shared fixed sets of values once in the owning feature or domain. Preserve existing values in responses, storage, or logs when consolidating definitions.
- Distinguish the operation outcome, the recorded status, and the reason. When a reason always determines the recorded status, define that mapping once with the reasons.

## Layout

- Group by role, not by file type; a flat folder mixing entry points, operations, helpers, and tests is a smell.
- Separate user-facing entry points, the operations they invoke, and the shared libs both depend on.
- Name directories for their role (entry, commands, lib), not their shape.
- Colocate tests with the code they cover.
- Keep the layout reorganizable: a unit must not depend on its own depth or path in the tree.

## Shared UI Component Collections

- Before introducing or expanding a shared UI component collection, confirm
  its directory layout and how callers will import components. Revisit the
  layout when a single-component pilot grows into a collection, even if every
  file is small.
- Follow the repository's existing convention. If there is none, give each
  independently reusable component its own named directory, with its private
  styles, tests, and helpers alongside it. Move code or styles to the
  collection level only when multiple components share them.
- Leave one-off and feature-private components under their existing conventions.
  Do not reorganize unrelated code to adopt this default.

## Import Paths

- Follow the language's import conventions and the conventions of the package being edited. Short relative references work well for neighboring modules that move together. Across packages, use the owning package's public entry points.
- When a reference traverses several parent directories or modules, prefer an established path that identifies the same target independently of the caller's location. Python can name the package directly, and Rust can start at `crate::` for a module in the same crate.
- In JavaScript or TypeScript, keep nearby imports such as `./OrderRow`. If the project already maps `@` to `src`, prefer `@/shared/formatDate` over `../../../shared/formatDate` when both resolve to the same file and the build, runtime, and tests support the alias. Keep the working relative path when there is no suitable alternative.

## Module Boundaries

- Identify the owner of rules, state, use cases, and external effects before choosing folders. A domain module and a deployment/package boundary need not coincide.
- Cross-module consumers use the owner's public contract instead of reaching into implementation files. Keep the contract focused on caller-visible behavior, types, errors, and events.
- Keep dependency direction explicit: business rules do not depend on UI or platform implementations; use capability interfaces when a use case needs external effects.
- Adapt layer names and directory depth to the project. Do not create empty layers or split files merely to match an architecture template.

## Good To Extract

- Stable, named configuration that helps the main entry stay focused: columns, fields, schemas, rules, metadata, field lists, option maps, status/display config, repeated defaults, or behavior settings.
- Config/constants reused within the same owner scope.
- Shared status, reason, and type codes identified through the [shared field check](#shared-fields).
- Independent sub-flows with their own request, loading, validation, submit, or error-handling lifecycle.
- Complex feature sub-flows or sub-components.
- Public types/contracts/schemas.
- Pure utilities with no feature-specific context.

## Keep Together

- Small logic that changes together.
- Feature code where splitting hurts reading flow.
- One-off helpers only used by the current file.

## Prefer

- Names that describe responsibility, not file shape.
- Local first, shared only after real reuse appears.
