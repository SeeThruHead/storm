---
id: sto-164d
status: closed
deps: []
links: []
created: 2026-12-06T08:46:40Z
type: feature
priority: 1
assignee: storm-lead
parent: sto-5jk5
tags: [client, observability]
---
# Spar's devtools in the deployed Storm, toggled on demand

Shane, 6 Dec: Spar's devtools are his trace viewer, front end to back end. Today they only run under the Vite dev server. Ship them in the built client on 4310 behind a key (e.g. Ctrl+A D), showing Spar's state changes, messages and the traces across the RPC connection to the server.

## Acceptance Criteria

On the deployed 4310 build, a key opens Spar's devtools; a chat send shows as one trace from the click through the RPC call to the server and back, with the client state changes alongside.

