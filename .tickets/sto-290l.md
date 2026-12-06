---
id: sto-290l
status: open
deps: []
links: []
created: 2026-12-06T08:30:58Z
type: task
priority: 3
assignee: Shane Keulen
parent: sto-5jk5
---
# Storm asks who is connecting: a login, not localhost meaning Shane

Today any connection without a token, which is any process that can reach 127.0.0.1:4310, acts as Shane. sto-q4oy gives agents their own tokens (header or HttpOnly cookie) but leaves the tokenless browser as Shane. Storm should know Shane by a credential too (a passkey or a token in the vault set as a cookie on first visit through sth-seat), so a local process with no credential is refused rather than treated as him.

## Acceptance Criteria

A connection with no credential is refused; Shane's browser is known by its credential; an e2e journey shows a tokenless request refused.


## Notes

**2026-12-06T10:28:19Z**

The Spar devtools span routes (GET /@spar/backend/0/spans and /spans/:traceId, apps/storm/src/server/Traces.ts, sto-164d) are served on the server's own origin beside the API. They answer anyone who can reach the server, the same as the API today. When Storm asks who is connecting, put them behind the same check. They carry only redacted span snapshots (names, timings, an allowlist of attributes), never payloads, headers, cookies or queries.
