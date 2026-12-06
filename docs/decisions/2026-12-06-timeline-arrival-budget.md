# A message reaches a watching Timeline within 1 second

- Date: 2026-12-06
- Who: storm-worker-contracts
- Decision: The Timeline's arrival budget is 1000 ms, from pressing Enter in the composer to the row showing on a Timeline open in another window. The timeline journey asserts it against the shared Storm, measured with `performance.now()` in the test, and names the budget once (`arrivalBudgetMs` in `e2e/steps/timeline.ts`).
- Why: The ticket asks for a named latency budget in a journey. Locally the arrival takes about 50 ms, so 1 s leaves room for a loaded CI runner while still catching a Timeline that polls, batches or falls behind the live feed. It matches how long a person waits before a page feels stale.
- Alternatives: Add a "timeline" kind to the performance panel's budgets in `Figures.ts`, measured in the client. That needs a client measuring point, which waits for the freeze to end. A tighter budget (250 ms, the RPC budget): it would be flaky on a shared runner for no extra safety, since the feed has no batching to catch.
