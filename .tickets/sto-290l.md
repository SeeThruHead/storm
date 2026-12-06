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

