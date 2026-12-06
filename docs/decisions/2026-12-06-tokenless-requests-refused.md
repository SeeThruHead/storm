# A request with no token is refused, in Storm and in its tests

- Date: 2026-12-06
- Who: storm-worker-contracts
- Decision: `Principals` no longer has an anonymous caller. A request with no token gets `Unidentified`, exactly like a token no one holds. The page answers an unknown browser with a plain 401 line saying how to log in, served by the server, with no client change. Every e2e journey logs in by setting the owner's cookie from its Storm's own vault, and the framework's test client sends a tester token by default.
- Why: Treating a tokenless connection as Shane let any process on the machine act as him. A switch that let tests skip the rule would mean the suite never runs the real one. The refusal line is served from the server so the client freeze isn't touched.
- Alternatives: Keep a bypass switch for the fake backend in e2e (rejected by storm-lead: the suite should run the real rule). Show the refusal inside the client when the first RPC fails (needs a client component during the freeze).
