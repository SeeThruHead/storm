# The graph editor sends every change through one command, and keeps undo in the window

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** Adding, connecting, changing, removing and undoing all go through `GraphCommands.made`, which calls `ApplyEdits`. After a change it keeps the inverse edits (from `inverseAll`) on an undo list in this window's state; undo applies the newest as a new batch. The editor is a panel beside the live graph: a list of nodes (the keyboard path, since the drawing is hidden from screen readers), a properties form for the selected node, and forms to add a node or connect two. Clicking a node in the drawing selects it. Edge kinds read as plain words ("talks to", "can start"). Keys act only while the node list has focus.
- **Why:** One path means a graph key, the current actor or a decision event can be added in one place later without touching the forms. The undo list is per window because undo is about what this person just did here; the log already holds every change for anyone.
- **Alternatives:** An undo list on the server (it would need to know which window made which edit, and would undo someone else's change from another device); editing directly on the drawing (no keyboard or screen reader path); separate commands each calling the API (the later keying would touch every one).
