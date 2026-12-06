# Shane holds a token in the vault, like the agents

- Date: 2026-12-06
- Who: storm-worker-contracts
- Decision: At startup the server mints the window owner's token into `secrets/<owner>/storm-token` (mode 600, kept across restarts), held by the same `PersonActor` that tokenless requests used to get, so facts keep their shape. The login service in `packages/identity` owns the owner's token, the agents' tokens and the login codes together.
- Why: The ticket asks that Shane be known by a credential, not by being on localhost. The vault already keeps the agents' tokens with the right permissions, and keeping the owner's actor the same means every fact, filter and test that names Shane still works.
- Alternatives: A passkey (WebAuthn). It is the stronger credential, but it needs real login UI, which waits for the Spar refresh, and it can come later as a second way to get the same cookie.
