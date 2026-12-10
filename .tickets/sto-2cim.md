---
id: sto-2cim
status: open
deps: []
links: []
created: 2026-12-10T18:12:12Z
type: bug
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [client, chat]
---
# Chat does not stay scrolled to the bottom after sending

Shane, 10 Dec: when he sends a message in Storm, the conversation does not keep him at the bottom. Expected: sending always scrolls to the newest message; while he is at the bottom the view stays pinned as replies and tool cards arrive; if he has scrolled up to read, new traffic does not yank him down (show a "jump to latest" button instead).

## Acceptance Criteria

Gherkin at phone and desktop sizes: send a message and see it at the bottom; a streamed reply keeps the view at the bottom; scrolled up, an incoming reply leaves the view still and offers a jump to the latest.
