# A test lists every HTTP route and fails if one answers a stranger

- Date: 2026-12-06
- Who: storm-worker-contracts
- Decision: `apps/storm/src/server/Web.ts` is the one list of the server's routes, used by `main.ts`, with `Web.open` naming the only routes a stranger may reach (the page and its assets, and `/login`). `Web.test.ts` builds those routes on a router that records every route added, then calls each route that is neither open nor an RPC endpoint without a token and fails unless it answers 401 or 403.
- Why: RPC actions are guarded by construction in `Server.layer`, but a plain HTTP route is added by hand and can skip the check. The devtools span routes (`/@spar/backend/0/spans`) landed on main while this was in review and answered anyone; the test caught them, and they now go through `forCallers` from `@storm/framework/Identity.ts`, which answers a stranger 401 before the handler runs.
- Alternatives: A global HTTP middleware that refuses everything without a token except an allowlist of paths. The page route is a catch-all `GET /*`, so an allowlist by path can't tell a new data route from a page path without a deny list, which is the thing that gets forgotten.
