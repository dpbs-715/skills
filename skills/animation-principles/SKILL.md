---
name: animation-principles
description: "Use when the user asks to design, explain, refine or critique movement, including animation principles, UI transitions, weight, character acting, camera moves and scroll choreography. Skip static design, fully specified style changes and playback wiring with no motion decision."
---

# Animation Principles

Start with what the viewer should understand or feel. Identify the moving
subject, the trigger or first pose, what stays fixed for reference and the
result. Preserve the requested medium, style and scope. Use only the guidance
that changes this particular action.

| Decision | Read |
| --- | --- |
| Which principles explain a choice, or why does an action look wrong? | [Twelve principles](references/twelve-principles.md) |
| How should an object accelerate, collide, settle or loop? How should a character carry weight? | [Timing, physics and acting](references/movement.md) |
| How do shots, camera moves, layers or scroll positions tell a story? | [Staging and choreography](references/choreography.md) |

For a single gesture, describe the path, pacing and finish in the terms of
the brief. For a sequence, block the decisive poses before adding secondary
movement. Choose timing in seconds, frames at a stated frame rate, or progress
along the controlling gesture. Explain principles through the visible change
they produce. A request to learn the full set can cover all twelve.

## Interactive transitions

- Keep the causal link visible. For a card opening into details, carry the
  selected image into its new position while the surrounding text changes.
  Keep the original hit area stable during hover.
- Acknowledge input immediately. Follow existing motion tokens. Decelerate
  into a resting position, accelerate an unobstructed departure and track
  direct manipulation without lag. Reserve anticipation and decorative
  overshoot for interactions that can afford the delay.
- On reversal, continue from the displayed pose. Preserve velocity where it
  helps continuity. Cancel stale completion callbacks so an old exit cannot
  hide a reopened panel. Keep focus and input tied to the current UI state.
- For reduced motion, offer the same information and controls with less
  spatial travel. A direct state change or a brief fade can preserve selection
  and feedback. Keep essential content available if playback never starts.

## Check the result

Watch at intended speed for focus and rhythm. Then inspect adjacent frames
around a contact, reversal, cut or loop boundary. Compare the subject against
a stable landmark. A single still can show composition but cannot establish
timing or smoothness.

For interactive work try rapid repeat, cancellation and the reduced-motion
path. For a performance concern inspect actual frame times on the target
device where possible. Separate uneven spacing in the authored motion from
missed frames at runtime.

Anchor review findings to a timestamp, progress range or reproducible action.
Describe the visible problem, suggest the smallest correction and say how to
check it. If only a brief, still or code is available, mark predictions and
leave playback quality unverified.
