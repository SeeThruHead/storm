# Inbox snooze choices and keys

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper
- **Decision:** Snooze offers one hour and tomorrow at 9:00. The 9:00 is computed in the browser from the Clock and the browser's own time zone, then sent as a UTC instant. The list keys (j and k or the arrows to move, Enter to open, r read, d done, s snooze an hour, S snooze until tomorrow, u reopen) act only while the inbox list has focus; every one also has a button. Enter on an item opens the sender's chat, or the chat a message ref points at.
- **Why:** Two choices cover "later today" and "tomorrow morning" without a picker. The server's time zone is not Shane's, so the browser computes the time. Letters must never act while Shane types in the composer, so the handler sits on the list, not the document; a journey types those letters in the composer to prove it.
- **Alternatives:** A date and time picker (more to build, slower to use); keys on the document guarded by checking the focused element (easy to get wrong for new inputs); computing 9:00 on the server (wrong time zone).
