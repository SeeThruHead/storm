---
id: sto-k2yx
status: in_progress
deps: [sto-lyc1]
links: []
created: 2026-12-06T04:44:28Z
type: task
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [client, design-system, prototype]
---
# Design system: tokens, theme and components on Spar

@storm/design-system: Herdr graphite tokens (dark default, light override), Orca's always-visible scrollbar, avatars (per-slice pixel sets from mockup-4), card, sidebar entry, chips, panel, dialog, key popup, message blocks. Components follow the front-end rules (capitalised, composition, tokens only). A story per component with an accessibility check. No edge stripes, no blinking.

## Acceptance Criteria

Every component has a story that plays in a real browser with an accessibility audit; themes switch by data; matches mockup-4 side by side.


## Not a themed @spar/ui (PM, from the brief)
@storm/design-system is Storm's own components written on Spar, not the Spar UI kit with a theme. Borrow an individual piece from @spar/ui only where it is genuinely the same thing, and name each borrowed piece in the package README.
