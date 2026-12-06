# Each agent's token lives in its own vault file, minted once

- **Date:** 2026-12-06
- **Who:** storm-worker-contracts (sto-q4oy)
- **Decision:** At startup the server gives every Agent node in the graph a 256-bit random token, stored as `secrets/<agent>/storm-token` (mode 600) in the vault the asks work added. An existing file is reused, so a token survives restarts. A token that matches no agent is refused (`Unidentified`), never taken as Shane.
- **Why:** An agent testing the UI needs a token it can read without asking anyone, and one that doesn't change under a saved cookie. The vault already owns owner-only files per agent. Refusing an unknown token means a misconfigured cookie fails loudly, instead of quietly showing the agent as Shane, which is the bug this ticket fixes.
- **Alternatives:** Minting a new token at every start (rejected: it breaks saved cookies). Treating an unknown token as anonymous (rejected for the reason above). Tokens for nodes added while the server runs: they get one at the next start, which the tests don't need yet. Every agent runs as the same OS user, so one agent can read another's file; that ends only with separate users or a login (sto-290l).
