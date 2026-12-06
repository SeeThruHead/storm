# The fake backend records letters in the receiving agent's transcript

- Date: 2026-12-06
- Who: storm-worker-foundation
- Decision: The fake sessions also provide a fake-only Letters service (heard). In the fake composition, a bridge layer (apps/storm/src/server/Fakes.ts) feeds every MessageSent in the graph's flow to it as a "<from>: <text>" user turn on the receiving agent's newest session. The composition still exposes only Sessions.
- Why: On the real backend a letter becomes a user turn in the agent's Claude transcript, so Shane's messages survive a reload. The fake dropped them, so no journey could cover reload behaviour, including the prompt jump to a message sent before a reload.
- Alternatives: Have the graph fake call the sessions fake directly. That breaks the rule that contexts don't import each other. Another option was to test reloads only against the real backend, but the e2e suite runs on the fake.
