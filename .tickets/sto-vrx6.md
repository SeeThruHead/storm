---
id: sto-vrx6
status: open
deps: []
links: []
created: 2026-12-10T18:18:05Z
type: bug
priority: 2
assignee: Shane Keulen
---
# A reload while the line is down shows the chat and what is waiting to send

After a reload with no socket, the outbox loads only after WhoAmI answers, and the chat needs the graph from WatchGraph to know its agent, so nothing shows until the line returns. Keep the last actor and graph on the device and render the chat and the outbox from them before the socket opens.

