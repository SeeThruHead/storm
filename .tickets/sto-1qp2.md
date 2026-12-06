---
id: sto-1qp2
status: closed
deps: []
links: []
created: 2026-12-06T06:40:11Z
type: task
priority: 3
assignee: Shane Keulen
parent: sto-5jk5
---
# Sidebar slice entry shows the slice's leader

Decided by the PM with Shane. A slice has no avatar of its own. Its sidebar entry shows the slice's leader: the node Shane's window is wired to (the PM, the lead, or a lone agent), with that leader's avatar and name. Selecting the entry opens the leader's chat. Drop the separate per-slice characters. Do not rename 'slice' yet; the word may change. Low priority, after the chat screen (sto-toui).


## Naming (PM decision)
Storm has no built-in word for a grouping: not "slice", not "team". The graph is group nodes; a graph may name its levels, and the UI shows those names or none. Remove "slice" from all user-facing text (for example the Ctrl+A popup's "the slice's chat" becomes the leader's name, or "chat"). Code and docs may keep the word internally.
