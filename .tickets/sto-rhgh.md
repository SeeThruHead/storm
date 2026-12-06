---
id: sto-rhgh
status: closed
deps: []
links: []
created: 2026-12-06T12:31:37Z
type: task
priority: 3
assignee: Shane Keulen
parent: sto-dolm
---
# The Timeline's past list reaches the browser in pages

Left out of sto-hv93 because it changes the protocol and the client: LogTimeline sends its whole past list to the browser, and builds it by reading the whole fact log. Page it: the server answers a window (newest first, with a cursor) and the browser asks for older pages as you scroll. New RPC fields only, old messages keep decoding.

## Acceptance Criteria

A journey on a log many pages long loads the first page, scrolls to the oldest row by fetching older pages, and the server never reads more than one page per request.


## Notes

The server half lands first (FactsPage, WatchFacts fromNow, FactFilter countedKinds and marks, the counts and marks projections; the old client keeps working). The client half follows once sto-dhhd lands: paging, server-side filters, chips from the counts with the Last hour filter on a quarter-hour boundary, and the journey.
