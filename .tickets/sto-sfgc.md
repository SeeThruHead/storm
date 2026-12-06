---
id: sto-sfgc
status: closed
deps: [sto-fl5r, sto-qnth]
links: []
created: 2026-12-06T04:44:28Z
type: task
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [client, terminal, prototype]
---
# Panes and the terminal: Ctrl+A % splits into xterm

@storm/terminal service with an xterm.js implementation; Ctrl+A % splits vertically into a terminal pane attached to the fake Sessions terminal byte stream; Ctrl+A x closes; as chat and as terminal; scrollback and resize.

## Acceptance Criteria

Gherkin journey: split, type a command, see the fake shell's output byte for byte, close the pane.

