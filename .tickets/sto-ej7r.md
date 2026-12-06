---
id: sto-ej7r
status: closed
deps: []
links: []
created: 2026-12-06T07:21:05Z
type: task
priority: 1
assignee: Shane Keulen
parent: sto-5jk5
tags: [client, server, rpc]
---
# Browser RPC over one WebSocket, not one HTTP connection per stream

The client talks to the server with RpcClient.layerProtocolHttp (StormApi.layerHttp, ndjson). Each RPC stream (WatchGraph, WatchStatuses, AttachTerminal per pane, the chat transcript watch, WatchFacts) holds one HTTP/1.1 connection open for as long as it runs, and Chrome allows six connections per origin. Once six are held, every other request (a SendFromWindow, a WriteTerminal keystroke, a ListTerminals) queues behind them and never completes, with no error.

Seen on sto-t6jo: one more always-open stream (WatchFacts in the Feed) made the chat send and terminal typing hang in the e2e suite every time (the composer kept its text, keystrokes never reached the shell). The Timeline now watches only while its page is mounted, but the headroom is small: two terminal panes plus the timeline plus the chat already reach the limit, and every new live view takes another connection.

What breaks today, or soon: a third terminal pane, any new always-on stream, several pages watching at once, and a second Storm tab in the same browser, which shares the six.

## Design

Serve and use Effect RPC over a single WebSocket (RpcServer websocket protocol on the server at /rpc/ws, RpcClient.layerProtocolSocket with the browser WebSocket in StormApi), so every call and stream is multiplexed over one connection. Keep /rpc over HTTP for the e2e steps and the CLI. Reconnect is the client's job: the Feed's retry already re-subscribes, and the Live store's factArrived and statusChanged are idempotent.

## Acceptance Criteria

An e2e journey that opens four terminal panes, the Timeline and the chat, then sends from the chat and types in the last pane, passes. On the HTTP protocol it hangs. The browser holds one connection to the server for all RPCs. A dropped socket reconnects and the views catch up without a reload.

With the chat open in one tab and the live graph in a second tab of the same browser context, a message sent from the chat reaches storm-pm and its reply appears.

