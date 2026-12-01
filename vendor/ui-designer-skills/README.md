# UI designer skill sources

These snapshots contain only the skill packages, so setup does not download three complete upstream repositories. `pnpm skills link` renders them for the UI designer role; it does not install them globally.

- `visual-design-foundations/` matches [wshobson/agents at `c96b5f6`](https://github.com/wshobson/agents/tree/c96b5f6552dba32e4492307493ee613581430715/plugins/ui-design/skills/visual-design-foundations) except for the local WCAG corrections: large-text thresholds, separate AAA ratios for normal and large text, and the white-on-blue contrast example. The upstream MIT `LICENSE` is included.
- `frontend-design/` matches [Anthropic's skill at `e4bb5d9`](https://github.com/anthropics/skills/tree/e4bb5d960d87126ff3b3a8af1a104b7db67560ba/skills/frontend-design), including `LICENSE.txt`.
- `impeccable/` is `.agents/skills/impeccable/` from the official [Impeccable 4.12.1 release](https://github.com/pbakaus/impeccable/releases/tag/skill-v4.12.1) at `4192acd`. The upstream `LICENSE` and `NOTICE.md` are included. The launcher fetches the pinned engine (0.1.33) on first use and verifies it against the bundled checksums.
