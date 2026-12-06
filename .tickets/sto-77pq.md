---
id: sto-77pq
status: in_progress
deps: []
links: []
created: 2026-12-06T08:56:28Z
type: bug
priority: 2
assignee: Shane Keulen
parent: sto-5jk5
---
# Ctrl+A [ and ] reach every prompt the rail shows, including those from before a reload

After a reload every earlier prompt comes only from the agent's transcript. The rail showed them, but the keyboard jump (promptKeys) built its list from the window's live messages with no transcript, so Ctrl+A [ and ] could not reach what was on screen. Found while making the prompt-jump journey wait on what the user sees.

## Acceptance Criteria

The keyboard jump walks the same prompts the rail shows, from one shared list. A journey sends, reloads, sends again and jumps back to the prompt sent before the reload. Prompts from before an agent's restart (the joined transcript of every recorded session) stay reachable.

