# A connection with no token acts as the graph's window owner, for now

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-q4oy)
- **Decision:** A request with no token acts as the Human who owns the windows in the graph (Shane in today's graph), named from the graph, not from a literal. If the graph has no window owner, it acts as a System actor named "nobody".
- **Why:** Storm has no login yet, and Shane's browser carries no token, so refusing tokenless requests would lock him out. Taking the owner from the graph keeps the code free of a hard-coded person.
- **Alternatives:** Refusing tokenless requests now (left for sto-290l, the login ticket). A hard-coded Shane actor (rejected: the graph already says who owns the window).
