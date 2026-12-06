# Each terminal's restore record is a JSON file beside its scrollback

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** What should run after a restart is kept as one file per terminal, `$STORM_DATA_DIR/terminals/<id>.json`, next to its `<id>.log` scrollback. It holds the terminal, its state (running, exited or stopped) and when it last printed. The holder owns the file and decodes it with a Schema; a file that does not decode is skipped with a warning.
- **Why:** The holder already owns the terminals folder and the scrollback files, and it must not depend on the server's database, which it outlives. One file per terminal means no shared file to lock or corrupt, and a terminal's record and screen sit side by side.
- **Alternatives:** A table in the server's SQLite database (the holder would need the server's storage and its migrations); one shared JSON file for all terminals (every write rewrites everyone's entry and races between terminals); facts in the fact log (the log belongs to the server, which the holder outlives).
