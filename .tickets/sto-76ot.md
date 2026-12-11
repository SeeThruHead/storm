---
id: sto-76ot
status: closed
deps: []
links: []
created: 2026-12-11T18:13:35Z
type: bug
priority: 3
assignee: Shane Keulen
tags: [tear, graph]
---
# Two messages sent at once can reach an agent in the opposite order to the chat

Found by the tear model packages/graph/src/tear/ChatOrderScheduled.tear.ts (test storm-chat-order-scheduled), real Graph runtime on tear's Effect scheduler with --schedule pct.

What happens, in order:
1. "from tab A 1" is sent from the storm window to storm-pm and arrives.
2. "from tab A 2" and "from tab B 2" are sent at the same moment (two windows, two tabs, or Shane and an agent both writing to storm-pm).
3. Network.send records the MessageSent fact and only then hands the message to the agent's mailbox (Deliver), with fiber yields between the two. tear picks an order where A2's fact is written before B2's, but B2 reaches the mailbox before A2.

What the user sees: the chat (built from the fact log) shows A1, A2, B2, while the agent reads A1, B2, A2. The agent can answer the later message first, or act on "use plan A" after "actually, use plan B".

The fact order and the mailbox order are decided in two separate steps with nothing tying them together.

Replay: cd packages/graph && bunx tear test src/tear/ChatOrderScheduled.tear.ts --test storm-chat-order-scheduled --replay tpbt1_VFBCVAEBAxkeFdZKI4UCAAACAAAAAQACAEAAAgAAAAIBAgABAgABC3J1bnRpbWU6YXBwAQsBDAICNTcCNTh60U-S --twice
Pinned in packages/graph/tear.pins.json.

## Acceptance Criteria

The replay token above passes, and bunx tear test src/tear/ChatOrderScheduled.tear.ts --runs 200 --schedule pct passes.

