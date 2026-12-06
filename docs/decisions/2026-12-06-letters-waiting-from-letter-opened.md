# What waits at a node is folded from the flows, with a new LetterOpened flow

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** A node records a `LetterOpened` flow the first time it starts on a letter. A letter waits at a node from its `MessageSent` (or `MessageResent`) until its `LetterOpened` or `MessageDeadLettered`; a queue's items are its entries. `Waiting.ts` folds this, `GetWaiting` answers it for one node (the real graph folds the log, the fake its own flows), and the editor asks before removing a node with anything waiting or an agent that is working. If the check fails, the editor asks anyway. The Timeline does not list opened letters.
- **Why:** Removing a node with letters in its mailbox loses them silently. Nothing recorded when a letter was taken out of the mailbox, so a count from facts needed that one fact. Folding the log keeps the count right after a restart, unlike the live pulse, which starts empty on each page.
- **Alternatives:** Reading the cluster's own message tables (internal storage that changes with Effect); counting in the browser from the live flow stream (wrong after a reload); asking before every removal (a prompt that says nothing teaches Shane to click through it).
