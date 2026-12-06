# Marks are declared per event kind, and a mark names its event's kind

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-6p5f), marks set by the PM through storm-lead
- **Decision:** Each kind in the taxonomy declares the marks Shane can give it; Storm's code gives no kind any marks (the default preset gives `decision` fine, question and terrible, see the decision on preset marks). A mark is a slug with an optional note, and marking again replaces the mark: the Timeline shows the latest mark per event. `MarkEvent` takes the event's id and its kind, and refuses a mark the kind doesn't declare. It doesn't look up whether the event exists.
- **Why:** Different kinds need different verdicts (a risk is watched or handled, not fine or terrible), so marks are configuration rather than code. Naming the kind in the request lets the graph check the mark against the taxonomy without reading the fact log back. A mark on an event that doesn't exist harms nothing: it never shows, because the Timeline only shows marks on events it lists.
- **Alternatives:** Fixed good, bad and unsure marks (the first plan, replaced by the PM's answer). Looking up the event's kind in the fact log on every mark (rejected for now: it adds a read and a scan to a click, for a check the Timeline already makes). Free-text marks (rejected: a filter needs a known set).
