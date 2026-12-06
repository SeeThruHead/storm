# A Timeline fact's kind widens to custom event kinds

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-6p5f)
- **Decision:** `Fact.kind` (and `FactFilter.kinds`) accept the old fixed kinds, a new `mark` kind, or any event kind slug. A fact gains two optional fields: `event` (its id, why and alternatives) and `marked` (the event, its kind, the mark and the note).
- **Why:** A declared kind has to reach the browser under its own name to get its own filter. Widening keeps every old fact decoding as before, and the new fields are optional, so the public protocol only grows.
- **Alternatives:** Mapping every event to the existing `other` kind (rejected: a custom kind couldn't have a filter). A separate stream for events (rejected: the Timeline would merge two streams and two orders).
