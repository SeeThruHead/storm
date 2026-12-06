---
id: sto-z2ik
status: closed
deps: []
links: []
created: 2026-12-06T11:43:05Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-5jk5
---
# Client gaps from the prototype audit, after the Spar refresh

From keeper's audit of the open tickets against their acceptance criteria (2026-12-06). Client work, for foundation once the refresh (sto-l7vv) lands. (1) Timeline: the Agent filter lists team names and an entry called 'agent' beside the agents; it should list agents only (sto-t6jo). (2) Design system: StatusDot has no story of its own, only inside TeamCard and SliceEntry (sto-k2yx). (3) Design system: the 'matches mockup-4 side by side' check is recorded nowhere; do it and record it (sto-k2yx). (4) Settings: the mapping row reads 'Agents, pool of agentss inside a team' (sto-pou6).

## Acceptance Criteria

The Timeline Agent filter lists only agents; a StatusDot story passes the play suite and axe audit in both themes; a side-by-side of the design system against mockup-4 is recorded in the design-system README with what differs and why; the typo is gone.


## Notes

**2026-12-06T11:53:49Z**

(5) Timeline: 'Jump to now' does not exist yet. (6) Timeline: live arrivals shift what you're reading; nothing anchors the scroll or holds new rows back. Both found by contracts on 2026-12-06 (sto-t6jo); each lands with its journey.

**2026-12-06T11:54:28Z**

Correction: (5) and (6) are wrong. Keeper's #73 shows the Timeline already has both: Pause holds new rows behind an 'N new' pill, and pressing it jumps to now. Both are covered by a journey there. Drop them.

**2026-12-06T11:54:59Z**

(5, refined) Timeline: while following live and scrolled down into older rows, newest-first rows insert at the top and move what you are reading. Anchor the scroll to the row in view (or hold arrivals behind the 'N new' pill once scrolled away from the top). Lands with a journey that scrolls down, receives a message and finds the same row in the same place. Pause and 'N new' already work (#73).

**2026-12-06T12:17:12Z**

Done in the client-audit-gaps PR. (1) The filter is 'Who' (storm-lead chose b): every actor with a row except teams; the stray 'agent' came from asks facts with no reader, now credited to their agent. (2) StatusDot story, plus a play test. (3) Side-by-side with mockup-4 in the design-system README. (4) Typo fixed in #72. (5) The browser's scroll anchoring already holds the row; the journey proves it and fails with anchoring off.
