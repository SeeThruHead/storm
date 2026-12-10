# Agent and Human are Effect services

Date: 10 Dec 2026
Who: storm-lead, step 3 of the plain-Effect architecture (sto-pfws)

## Decision

Two of Storm's three primitives are now plain Effect services in `packages/sessions/src/agent`:

- `Agent` starts a harness session from an `AgentSpec` and hands back the session (`take` a letter, read the `transcript`). `Agent.claudeCode` is the one implementation today, built on the existing Claude Code session. A Pi, AHP or Storm-owned harness is another layer of the same service.
- `Human` asks Shane a question or for a secret and waits for his answer. `Human.asks` is built on the existing `Asks` store, which writes every question and answer to the fact log. The agent tools `ask` and `ask_secret` go through `Human`, not `Asks`.

storm-pm, and every other Agent node, now starts through `Agent` (`AgentKind` takes the service instead of calling `AgentSession.start`), and `Real.ts` provides `Agent.claudeCode` and `Human.asks`. A program that wants an agent or a human needs only these two services, with no graph around them.

## How the wait survives a restart

A question asked before a restart is expired when Storm starts again, and the turn that asked it is delivered again by Cluster, marked as delivered again after an interruption, so the agent knows not to ask twice. Shane can still answer the expired question: with nobody waiting on it, the answer goes to the agent as a letter, and the agent's next turn acts on it. The journey "A question the PM asks me survives a server restart, and my answer reaches it" plays this through the real server, the browser and the Claude stand-in.

## Alternatives

- Keep the open question waiting across the restart and let a repeated ask rejoin it. Rejected for now: it depends on the agent asking again with the same words, which a real model does not promise, and the letter path already delivers the answer.
- One `Primitives` service holding agent, human and terminal. Rejected: each has its own implementations (harnesses, the inbox, holders) and a program should ask only for what it uses.
