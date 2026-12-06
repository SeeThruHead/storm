# The screen mapping is kept as facts, newest wins

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** `SetMapping` logs a `graph.mapping-set` fact holding the whole mapping and who set it. At start the real graph uses the newest such fact, or the default mapping when there is none. `WatchMapping` streams the mapping now and on each change, and the client's feed watches it instead of loading it once, so the sidebar follows a change made anywhere.
- **Why:** Settings must change the mapping, and the change must outlast a restart and show who made it. Storing the whole mapping keeps each fact readable alone.
- **Alternatives:** Rule-level edit facts (more facts, and a reader needs every one to know the mapping); writing the mapping to a file (the file is the starting graph, not a record, and changes would not be on the Timeline).
