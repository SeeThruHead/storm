# A message records its sender as an Actor, and the Timeline files it under them

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-q4oy)
- **Decision:** `Message` and the `MessageSent` flow gain an optional `sender: Actor`. SendFromWindow and the late-answer letters sign each message with the caller. An agent's letter reads `Message from storm-window (typed by storm-lead)`, and the chat shows that agent's name and face, both live and after a reload. The Timeline puts a signed message under its sender, as `through storm-window to storm-pm: ...`, so Shane's own messages are now filed under Shane rather than under storm-window.
- **Why:** The window node says where a message came in, not who typed it. Keeping both answers both questions. The field is optional, so old facts and messages still decode, as the public protocol rules require. The "typed by" mark lets the receiving agent, and the chat rebuilt from its transcript, know the sender without a new transcript entry type.
- **Alternatives:** Replacing `from` with the sender (rejected: it breaks routing and changes stored data's meaning). Signing only agent-typed messages (rejected: the Timeline should name the real sender every time). A new transcript entry kind for typed-by (rejected: a larger contract change for the same information).
