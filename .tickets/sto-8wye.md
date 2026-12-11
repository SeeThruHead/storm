---
id: sto-8wye
status: closed
deps: []
links: []
created: 2026-12-11T18:13:35Z
type: bug
priority: 2
assignee: Shane Keulen
tags: [tear, graph]
---
# A window message retried after a failed fan-out reaches the first agent twice

Found by the tear model packages/graph/src/tear/WindowFanout.tear.ts (test storm-window-fanout), real Graph runtime, ActionKeys and the SendFromWindow handler body.

What happens, in order:
1. The storm window has two edges, to storm-pm and to helper.
2. Shane sends "message 1" from the window. Graph.sendFromWindow sends to each outlet in turn: storm-pm gets its MessageSent fact and the message is delivered.
3. Writing the MessageSent fact for helper fails every try (the fact log is briefly unavailable), so the whole SendFromWindow fails with FactUnrecorded.
4. Because the run failed, ActionKeys.once keeps nothing under the action key. The client outbox treats FactUnrecorded as a refusal (only RpcClientError is retried on its own), so the item shows as Failed with a Retry button.
5. Shane presses Retry. The same key is sent again, finds nothing kept, and runs sendFromWindow from the start.

What the user sees: storm-pm receives "message 1" twice, and the chat shows it sent to storm-pm twice. The same happens when the mailbox Deliver for the second edge fails (Undelivered), and any time a multi-edge send fails after the first edge.

Replay: cd packages/graph && bunx tear test src/tear/WindowFanout.tear.ts --test storm-window-fanout --replay tpbt1_VFBCVAEBsxiADk5zZUMDAAIDAAAAAAAAAwAAAAAAAwQAAAAACUpCRA --twice
Pinned in packages/graph/tear.pins.json.

## Acceptance Criteria

The replay token above passes: a retried window message reaches each agent once, and bunx tear test src/tear/WindowFanout.tear.ts --runs 200 passes.

