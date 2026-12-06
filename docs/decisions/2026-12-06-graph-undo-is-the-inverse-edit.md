# Undo applies the inverse edit as a new fact, and node kinds never change

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** `Edit.inverse(before, edit)` gives the edits that undo an edit: add and remove swap, connect and cut swap, a change restores the old node, and removing a node comes back as adding it plus reconnecting every edge it had. `ApplyEdits` applies a non-empty batch all or nothing, so undoing a removal is one step. Undo is logged as new edits; nothing in the log is deleted. `ChangeNode` replaces a node's properties and refuses to change its kind.
- **Why:** The log is the history, so undo has to be something that happened, not an erasure. Restoring a removed node without its edges would leave the graph silently rewired. Changing a node's kind would change what it is (an agent into a queue), which is a removal and an addition, not an edit.
- **Alternatives:** Undo by dropping the last fact (rewrites history, and the Timeline would lose it); one undo per edit with no batch (a removed node's edges would come back one at a time, half-wired in between); letting ChangeNode change kinds (the running node behind it would not match).
