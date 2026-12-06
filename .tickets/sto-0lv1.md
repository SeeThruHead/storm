---
id: sto-0lv1
status: closed
deps: []
links: []
created: 2026-12-06T11:39:11Z
type: bug
priority: 3
assignee: Shane Keulen
parent: sto-5jk5
---
# A key pressed before the page has loaded is not lost

Found by keeper's hand-over journey fix (#69): after a reload, Ctrl+A % pressed before the page had listed its terminals produced no StartTerminal at all; the press was silently dropped. The rule is that nothing the user did is lost. A command pressed while the page is still loading either runs once the state it needs has arrived, or is refused visibly. Client work, so after the Spar refresh (sto-l7vv).

## Acceptance Criteria

A journey presses Ctrl+A % immediately after reload, before the terminal list arrives, and gets a new pane once it loads; a property test of the keypress queue shows no command dropped or run twice.

