# Recorded events travel no edge and are kept as graph flow facts

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-6p5f)
- **Decision:** An agent records an event with the `record_decision` tool (what, why, alternatives, in one call) or `record_event` (a declared kind and a text). The graph checks the node may record that kind, and writes an `EventRecorded` flow, with its own `EventId`, to the fact log, like every other flow. Shane's mark is an `EventMarked` flow signed with the caller from the connection. Neither is delivered to any node. Every agent's brief ends with one standing line telling it to record each design or technical decision as it makes it.
- **Why:** A decision is for Shane to review later, not a message another agent should act on, so sending it along an edge would wake agents for nothing and need edges that mean nothing. Keeping it as a flow fact means it replays, shows on the Timeline and survives restarts with no new store.
- **Alternatives:** A message to Shane's window (rejected: it would land in the chat and the inbox as if it needed an answer). A new table for decisions (rejected: the fact log already orders, keeps and replays flows). Asking the model to write decision files (rejected: Shane couldn't filter or mark them in Storm).
