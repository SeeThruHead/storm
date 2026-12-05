# Shane's feedback on the first mockup (5 Dec, verbatim intent)

## Keep
- The cards across the top for each worker: very good.
- The bash/terminal view looks pretty good.
- The team graph is pretty good (humans, nightly schedule, lead, spawns).
- PR lifecycle states, live structures, visualising what's happening.
- Seeing the chats and talking to them.
- "As chat": turning any terminal into a chat is cool.
- Light mode is pretty nice.

## Change
- **Too ugly: all the hard lines.** Fewer lines, fewer buttons, less chrome. "Less buttons. Less ugly things."
- **Look much more like Orca.** Reference shots: `~/tmp/investigations/agent-apps/report-images/orca-*.jpg` (13 images). Take its design cues for the sidebar, sessions and terminal.
- **The PM is one of the cards.** It is an agent session too: PM, lead, three workers all as cards. There must be a way back to the PM from the lead (no separate "Back to Storm PM" button: the card is the way).
- **Avatars:** each agent gets its own avatar, not all the PM's.
- **Mega Man icons are the wrong size.**
- **Sidebar bigger, information at a glance:** what each worker is doing, how many are running. Like Orca, the sidebar grows as more sessions start.
- **Graph:** pan with middle-mouse drag. A schedule node ("nightly") shouldn't share the human colour. "fires" is unclear: label edges in plain words.
- **Key bindings:** the "Enter / Shift+Enter / Cmd+B prefix" hint bar is gross; remove it. The "1 chat 2 split 3 graph 4 live" bar is unclear; remove or make it self-explanatory. Panes follow tmux: Ctrl+A then Shift+5 (`%`) is a vertical split, and a new pane is a terminal; there must be a way to exit/close a pane. Not an "Open terminal" button. Shane, follow-up: "Maybe there's a special button for creating a new chat, if you want two chats going on. But two chats is a little weird: a chat belongs to an agent, and each pane to an agent, so having two chats feels wrong." So: chat is the agent's own view (one per agent); split panes hold terminals; whether a second chat exists at all is an open question for the design, not a default.
- **Tickets view sucks;** the queue view is unclear. Rethink both.
- **Colours too blue;** theme will be configurable, but the default needs to be better.
- The state machine view feels like Tether (software factory, gates, pi-durable): look for learnings in `~/code/tether`.

## Ask
"Do you have any more options?" Make two or three distinct alternative directions, each Orca-informed, with the fixes above, so he can compare.
