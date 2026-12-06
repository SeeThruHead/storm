# A restored terminal starts in the folder sampled from /proc

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** The holder reads `/proc/<pid>/cwd` for each terminal every 10 seconds and writes the folder into the terminal's record only when it changed. Restore starts the terminal there, or in the folder it started in when none was recorded or there is no `/proc`.
- **Why:** A shell usually moves into a project after it starts, and coming back in the old folder loses that. A schedule catches the folder before a crash or a power cut, where nothing runs at the end; writing only on change keeps disk writes rare.
- **Alternatives:** Read the folder when a terminal exits or is stopped (those terminals are not restored, so it never helps); read it on a clean shutdown only (misses crashes and power cuts); ask the shell to report its folder through a prompt hook (needs shell configuration and does not cover other programs).
