---
id: sto-lknt
status: in_progress
deps: [sto-okzs]
links: []
created: 2026-12-06T05:06:09Z
type: task
priority: 0
assignee: storm-lead
parent: sto-5jk5
tags: [prototype, chat, sessions]
---
# Agents through the Claude Agent SDK, one session per agent node

The Chat service's Agent SDK layer: each agent node's entity owns one Claude session (resumable), its input from its mailbox and its output through its outlets. Its tools are generated from its outlets (tell_lead, enqueue_tickets) plus the terminal tools. Transcript entries go through Conversation into chat blocks (text, tool cards, diffs, todos, images, questions, secret prompts). Agent-to-agent turns folded by default per the brief's node and edge settings. Secrets go through the vault, never into a message.

## Acceptance Criteria

A real session answers a message sent along an edge and its reply travels back along an edge; it cannot address a node it has no edge to (its tool list proves it); a question card is answered from the client; the session resumes after a server restart.


## Notes (storm-lead)
- Port 4310, reached from Shane's Mac with `sth-seat open` (PM, 6 Dec).
- Auth is pending Shane's answer. Orca runs the Agent SDK with a custom spawn of the user's own `claude` binary (chat spike), so his Claude login is an option as well as an API key. Build the layer so the spawn and credentials are config, not code.
