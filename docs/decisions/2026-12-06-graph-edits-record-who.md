# Graph edits record who made them, in a new fact kind

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** New graph edits are logged as `graph.edit-made` facts holding `{ edit, by }`, where `by` is an Actor. The graph replays both these and the older `graph.edited` facts (a bare edit) in log order, and the Timeline shows each edit by whoever made it. Until a current-actor service exists, the real composition records the window's owner from the graph options. A key naming the graph can be added later as an optional field beside `edit` and `by`.
- **Why:** The wiring is the permission, so who changed it has to be on record. The stored data of `graph.edited` cannot be given a new shape, because public facts only grow. A separate kind keeps every old fact decoding as it did.
- **Alternatives:** Adding `by` beside the edit's own fields in `graph.edited` (mixes two meanings in one object, and a future edit field named `by` would collide); a separate "who" fact next to each edit (two facts that must stay paired).
