# Frontend Engineering

Apply the checks that match the affected user flow. Follow the project's framework, accessibility conventions, and shared engineering rules.

## Components and Styles

- Before building or styling interactive UI, search existing components and CSS class families for the same pattern, including option cards, questionnaires, modals, forms, notices, and buttons. Reuse or extend existing variants and design tokens.
- When the affected area has duplicate components or styles, compare their callers, states, and layout constraints. Consolidate equivalent behavior at the nearest shared owner. Keep genuine differences explicit and verify existing callers; avoid unrelated rewrites.

## Display Labels and Bound Values

- When implementing or reviewing an object label, use the display name defined by the API (often `*Name`) consistently in lists, detail views, selector options and selected text. Do not append or substitute an internal code or ID by default. Keep the code or business number visible when the field explicitly calls for it.
- If the name is missing, resolve it through the project's existing authoritative mapping. If there is no match, follow the project's empty-value convention.
- Check the visible label and the bound value separately. Preserve the keys and types required for selection, queries, submissions and relationships, even when the name is missing.

## Contextual Help

- Implement behavior without adding unsolicited explanations or help icons. A request to prefill a field or create a version on save does not ask for those rules to appear in the UI. Flag such additions during review, even when the wording is accurate.
- When help is requested or required by the design, place it near the relevant field, heading or action. Follow the project's patterns and support the intended input methods. A `?` with a tooltip is one option. Honor explicit requests for persistent text or a specific placement.
- Keep necessary validation messages, submission status, errors and warnings visible when relevant, without requiring users to open help.

## Submission and Recovery

- For controls that change backend state, execute a command, or submit a decision, guard the action synchronously before dispatch. Route clicks, keyboard submission, and other entry points through the same guard.
- Show loading feedback immediately on the triggering control. Lock competing actions on the same form or surface, not unrelated work. Keep pending and disabled states accessible.
- Distinguish acceptance from completion. If a response only acknowledges a request, keep it pending until a matching event or snapshot confirms the transition. A stale response must not complete a newer operation. Do not rely on a timer or an unconditional request-finally block.
- On explicit rejection or failure, release the guard promptly, preserve recoverable input, show the error, and allow retry. If the result is unknown, reconcile it with the authoritative state before repeating a potentially completed write.

## Verification

Exercise the affected flow from input through its visible and persisted result. Check rapid repeated activation, pending feedback, competing controls, success, failure and retry. For asynchronous completion, also check delayed confirmation and stale events. Verify affected callers of shared UI. Report any paths that could not be exercised.
