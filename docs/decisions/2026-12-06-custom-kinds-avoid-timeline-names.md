# A custom event kind can't take a name the Timeline already uses

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-6p5f), from storm-lead's review of #58
- **Decision:** The Timeline's own fact kinds (`message`, `error`, `pr` and the rest) and its filter names (`tool`, `code`, `ci`, `ask`, `plan` and the rest) move to one list in the kernel (`ShownKinds.ts`). The Timeline's `FactKind` and the client's filters are built from that list. A graph that declares an event kind with one of those names, or a name that isn't a lower-case slug, is refused when it is decoded. An agent asking `record_event` for such a kind gets a tool error back.
- **Why:** A custom kind called `message` would share a filter (and a list key) with the built-in messages, so neither filter would mean what it says. Effect's `Schema.Record` silently drops keys that fail the key schema, so the check runs on the whole events map, and a bad name is refused rather than quietly lost.
- **Alternatives:** Prefixing custom kinds on the Timeline (rejected: the names Shane wrote wouldn't be the names he sees). Refusing only the fact kinds (rejected: the filter names collide the same way). Checking each key through the record's key schema (rejected: it drops the key instead of refusing the graph).
