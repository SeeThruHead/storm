# The chat agent's transcript lives in Live state

- Date: 2026-12-06
- Who: storm-worker-foundation
- Decision: The client's Feed watches the chat agent's transcript and stores it in Live state as a cache of what the server sent. The chat's items, its rail and the Ctrl+A [ and ] prompt jump are all derived from that one state (Derive.chatItems, Derive.prompts, Derive.promptKeys).
- Why: The rail and the keyboard jump read different lists. The rail used the transcript the Chat component streamed, while the jump used only the window's live messages, so after a reload Ctrl+A could not reach prompts on screen. One state, with both views derived from it, makes that drift impossible.
- Alternatives: Keep the transcript stream in the Chat component and copy its prompt list into Live state for the key command. This stores a derived value, which can go stale, and the jump would break whenever the chat isn't mounted. Another option was to run the prompt jump inside the Chat component, but the key bindings are shell commands that run against Live state.
