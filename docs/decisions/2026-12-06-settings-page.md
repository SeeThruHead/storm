# The Settings page edits the mapping and team processes through the existing paths

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** Settings (`storm/settings`) has five sections. Mapping lists each rule as a sentence ("Nodes that are a team") with a select for its sidebar and strip placement, and saves the whole mapping with `SetMapping`, so the sidebar changes at once and the change is a logged fact with who made it. Processes lists the known processes and gives each team a select that saves a `ChangeNode` through the graph editor's `editGraph`, so it can be undone like any edit. Widgets and theme save preferences. Viewpoint and outside tools are read-only: the viewpoint is set where Storm runs, and Storm has no outside adapters yet. Picking the same placement again keeps that placement's extras (such as a rollup of running work); picking another drops them.
- **Why:** Every change already has one logged path; Settings reuses them so the Timeline, undo and the later CurrentActor switch need nothing new here.
- **Alternatives:** Editing the mapping as raw JSON (easy to break, no accessible form); a separate settings fact for the mapping (a second source beside `graph.mapping-set`).
