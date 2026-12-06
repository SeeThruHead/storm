---
id: sto-q4oy
status: closed
deps: []
links: []
created: 2026-12-06T08:14:46Z
type: bug
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [chat, identity]
---
# A message records who actually sent it, not just which window

storm-lead's test messages in Shane's chat show as 'Shane': anything sent through a window node is labelled as the window's owner. Each message carries its real sender (an Actor: a human principal or an agent), set by whoever called SendFromWindow, and the chat and Timeline show that sender.

## Acceptance Criteria

A message an agent sends through Shane's window shows the agent's name and face, not Shane's; the Timeline records the real sender; an e2e test covers it.

