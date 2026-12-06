# The byte-for-byte pane check compares the socket's terminal chunks with a file the shell wrote

- Date: 2026-12-06
- Who: storm-worker-contracts
- Decision: The terminal journey has the shell `printf` colours, a tab, wide characters and 900 random bytes of base64 through `tee` into a file. The `wire` fixture records every terminal chunk the server sends the page over its socket, decoded from base64. The journey checks that the file's bytes appear unchanged and in order inside what the pane received. The output has no newline, so the PTY's line discipline can't legitimately change it.
- Why: xterm's rendered rows drop escape sequences and wrap lines, so reading the screen can't show byte equality. The socket is the last point before the pane's own `screen.write`, and the file is exactly what the program wrote. The fixture routes the socket, which only catches connections opened after it starts, so the scenario reloads the page first.
- Alternatives: Hook `screen.write` in the client to expose what xterm got (a client change during the freeze). Compare the server's scrollback file with the shell output (it skips the transport and the pane entirely).
