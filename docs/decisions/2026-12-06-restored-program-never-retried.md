# A restored program that exits is never retried

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** A restored program that exits, however soon, is recorded as exited with its exit shown in the pane, and the next holder start does not bring it back. A stopped terminal is recorded as stopped and stays down too.
- **Why:** A program that fails at once would otherwise restart on every holder start, a restart loop that hides its exit message. Showing the exit lets the user see why and start it again.
- **Alternatives:** Retry with a backoff (still loops, and hides the cause); retry only if it ran longer than a few seconds (needs a threshold that guesses what counts as a failure).
