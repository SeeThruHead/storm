# A transcript is used only while its agent is the one being chatted with

- Date: 2026-12-06
- Who: storm-worker-foundation
- Decision: Derive uses state.transcript only when its agent equals the current chat agent; otherwise the chat is built as if there were no transcript yet.
- Why: When Shane switches agents, the old agent's transcript stays in state until the new one arrives. Without the check, the new chat would briefly show the old agent's entries and the prompt jump would walk them.
- Alternatives: Clear the transcript in the agentPicked and slicePicked actions. That ties every picking action to the transcript and misses any other way the chat agent can change (a graph edit, a new leader), while the check holds however the agent changes.
