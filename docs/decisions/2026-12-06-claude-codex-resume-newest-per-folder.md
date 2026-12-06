# claude and codex resume their newest session, one terminal per folder

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** A restored `claude` terminal runs `claude --continue` and a restored `codex` terminal runs `codex resume --last`, in the same folder. Both pick the newest session in that folder, so when several of the same program ran in one folder only the most recently active one resumes; the others start fresh and their restored line says so. Any other program, shells included, reruns its own command.
- **Why:** Storm does not learn a CLI's session id today, so resuming by id is not possible. Letting every terminal resume would put two terminals on the same session. The most recently active one is the session the user was most likely in.
- **Alternatives:** Resume by session id (needs Storm to read the id from each CLI, a separate piece of work); resume every terminal with `--continue` (two terminals sharing one session); never resume, always start fresh (loses the conversation in the common one-terminal case).
