# The caller comes from the connection, never from the payload

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-q4oy)
- **Decision:** Who calls an action is read from the connection by one RPC middleware in the framework (`Identified`). It takes a token from `Authorization: Bearer` or the HttpOnly cookie `storm_token`, asks `Principals` whose token it is, and gives handlers a `CurrentActor`. Only the action groups that need the caller declare the middleware (graph and sessions today). No action takes a sender field.
- **Why:** A sender field can be filled in by anyone, so it can't be trusted. A browser can't set headers on a WebSocket, but it sends cookies with the upgrade request, so the cookie covers the socket and the header covers HTTP and scripts. Declaring the middleware per group keeps the cluster's entity groups and the other actions as they are.
- **Alternatives:** A `sender` field on SendFromWindow (rejected: the caller could claim anyone). The middleware on every group through `Action.group` (rejected: it would also apply to the cluster mailboxes, which have no connection). A token in the served page (rejected: anything that can load the page could read it).
