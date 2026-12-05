# Shane's earlier ideas, gathered for Storm

Collected by storm-pm on 5 Dec 2026 from his past AI sessions (`sth-mcp chat-history`) and the docs of his own repos. One section per source. Each idea says what it is, quotes Shane where his own words were found (session id and date, so `sth-mcp chat-history turn --session <id> --seq <n>` finds it), where it lives, and what it could give Storm (contexts and primitives as named in `docs/brief.md` and `docs/design.html`). Work content is left out on purpose.

Quotes from the same Mac mini session (`mac-mini/claude:55369201-d496-487b-b929-d7e8fb6484bb`) are dated by its neighbouring turns, which fall on 31 Oct and 1 Nov 2026.

## 1. Tether: durable agents, blueprints and gates

Where: `~/code/tether` (AGENTS.md has the whole design), its workflow UI kit in the Gitea repo `sth/effect-workflow-ui`.

- **Blueprints.** "Durable agents (pi-durable) beside a durable workflow engine (Effect workflow). An engineer writes a blueprint: an Effect workflow whose steps are deterministic activities, agent steps, or waits. The platform makes all three durable, observable and gated." A blueprint is a plain Effect workflow plus a small descriptor (name, input schema, instance config, triggers) that tells the host how to show and start it; the SDK does not wrap Effect.
  - Shane: "I do not want people to have to set up effect workflow server in order to do this. I just want them to run the tether server, write their effect workflows, and they should just work." (session 55369201, around seq 3741)
  - For Storm: the workflow node kind Shane asked about ("maybe a node could be a workflow"). A blueprint descriptor is close to what a graph node needs: input schema, config schema, triggers.
- **Upgrading a running workflow is a fork.** Shane: "Upgrade this workflow. If they broke it, that's on them. We could compare what was saved versus the replay. Or even just throw away the old stuff, because you can replay everything that matches, but when you start to diverge, you're just forking, so you just stop replaying." (session 55369201, near seq 3750)
  - For Storm: the "self-improving without rewrites" goal. When the live graph or a workflow node changes, runs in progress replay up to the first divergence and carry on from there.
- **Every step attempt is a row.** Each attempt records why it started (first, retry, restart after a crash), its input, its output or full failure, and which boot ran it. The console shows a run as a timeline with a Steps tab. Retries only happen on errors marked retryable, so writes (a comment, a PR) never repeat.
  - For Storm: the observability section Shane asked for ("Tether has a workflow UI step"), and the rule that only reads retry.
- **Out of tokens is a durable wait.** An agent step that hits a usage limit sleeps on a durable clock, then sends "carry on" into the same conversation, up to 40 times.
  - For Storm: the "Usage Limit Hit" event on the board becomes a durable timer, not a dead agent.
- **Claude Code as an agent kind.** Tether runs `claude -p` with stream-json in a box, reads events into one answer type, opens a span per model turn and tool call, copies the session file out after every run, and keys each answer by request so a retry never runs a turn twice.
  - For Storm: a working answer to part of the chat-mode spike (headless Claude Code as stream-json), and the request-key idempotency for sends.
- **The ward: deny and redirect at the boundary.** Every box's traffic goes through a proxy that enforces the run's policy and tells the agent what to do instead.
- **Agents are tools.** Shane: "Agents that I use in Drive are different than agents that I give a task and I let run. Now, I think the line is blurring." "Agents are tools. Nothing more." (session 55369201, near seq 4068)

## 2. Junior, compared with blueprints

Shane pasted David Cramer's "A Little Determinism" post (Sentry's Junior, an agent-led "slopware factory") into session 55369201 (seq 4066, 31 Oct 2026). The comparison that came out of it:

- **Blueprints make the workflow the boss:** the script fixes the order, the agent fills in steps, and determinism comes from the agent never choosing what happens next.
- **Junior makes the agent the boss:** a full shell, its own path, with determinism only at the edges: (1) a forbidden action comes back refused with the tool to use instead; (2) outside reactions (checks failed, changes requested) arrive as new messages that wake the run, so nobody polls.
- For Storm: both are needed and the graph can hold both. Refusal naming the alternative is exactly the brief's "an action not allowed by the graph is refused with a message naming the missing edge". Reactions as messages are the policies module and automations.

## 3. Hangar: a runner per machine, a hub, one client

Where: `~/code/sth-hangar`, `docs/architecture.md`. Hangar was planned to replace Herdr, its mods, and the sth-herdr hub and apps, all in TypeScript and Effect. It is the closest prior attempt at what Storm's Sessions context and client need.

- **The runner owns the terminals.** One Bun and Effect process per machine; every terminal, reader and connection is a supervised fiber; `Bun.Terminal` gives real PTYs without Rust.
- **Durable terminals.** A local SQLite record of what should be running (command, folder, environment, size, layout, the agent's session id), scrollback appended to disk, and restore rules per program (`claude --resume <id>`, `codex resume <id>`, a shell in the same folder). A reconcile loop restores anything that should run and doesn't. Updates wait until no agent is mid-turn. A prompt cut off mid-delivery is checked against the conversation before it is sent again.
  - For Storm: a ready answer to Shane's "restart the application and all your agents are still running", and input for the sessions spike.
- **Never lose anything.** "Never lose anything you typed, said or sent. A sent message never comes back into the message box." "Spend no battery or network when nothing changes: no polling anywhere."
- **Scale.** Shane: "and it should know to optimize for 50+ agents across 3+ machines" (`sthdev/claude:5add60d9-5d3e-42e4-94d0-d87377052081`, seq 1308, 16 Nov 2026). The designs used a fixture of 55 agents on 3 machines.
  - For Storm: the sidebar and the 20-graph gallery should be drawn at that load.
- **Chat agents and project agents differ by one flag.** A chat needs no folder; it can be given a project later and the conversation carries on.
- **Mods fill slots.** A mod is a manifest (the slots it fills: sidebar section, agent card, agent page panel, command, whole layout; settings schema; layouts per screen size; what it may read and do) plus model, update and view, run in a Web Worker. First-party tools (nudge, handoff, notifications, review desk, sidediff) become mods with no private door.
  - For Storm: the layout DSL and "the graph decides the UI". Slots are where graph views render; a manifest declares what a view needs from the graph.
- **Hidden roles.** A review session has a hidden reviewer agent: not in the sidebar, terminal only from a debug menu, reached only through comments.
  - For Storm: visibility as part of the graph, already shown working.

## 4. sth-life: domains, handlers and the bus

Where: `~/code/sth-life`, `docs/architecture.md`.

- **A modular monolith that can split.** Apps share only published events and public RPC; splitting them into containers changes only platform code. (Shane, 24 Oct 2026, recorded in the doc.)
- **The bus.** Outbox in the publisher's transaction, a relay that never gives up, an append-only bus log that refuses duplicate ids, subscribers that save their position in the same transaction as the changes. Nothing lost, nothing handled twice.
- **"A read is always a copy; only a command is consistent"** (Shane, 25 Oct 2026, recorded in the doc). A decision that depends on another domain's state is a command to that domain, carrying a caller-chosen id so a retry returns the first answer.
- **One definition per action** gives the RPC group and the MCP toolkit; the public HTTP API is declared apart, because agents adapt and code does not.
- For Storm: the cross-module design on the design page, the work queue and outbox primitives, and the rule for idempotent commands between contexts and between nodes.

## 5. Macro: the action kernel and its log

Where: `~/code/macro`, `docs/architecture.md` (decisions 1 to 9).

- **Event sourcing, but not choreography.** Every change is a command checked then recorded as events; what the app shows is folded from the log. "One handler per action reads top to bottom: decode, check access, decide against current state, append events, update the projections it owns and write outbox rows, all in one transaction. Nothing subscribes to events to decide what happens next."
- **Its own log over `effect/sql`, not `effect/eventlog`.** A spike built the same case both ways. The reason given: on eventlog a client write is already committed on the device before the server sees it, and a refused write retries forever and blocks later writes. Macro needs commands refused before anything is recorded.
  - For Storm: this contradicts the design page, which says "effect/eventlog: Use" for the event log. storm-lead should read Macro's decision before settling it.
- **One definition per entity kind,** instead of upstream's registration checklist that every launch missed part of.
- For Storm: the action definition in `@storm/framework`, and the event log primitive.

## 6. Forkyard: an Effect config file

Where: `~/code/forkyard`, README.

- A `forkyard.config.ts` written with a small typed builder (`defineStack`, `node`, `Sqlite.file`, `watch`) describes the whole stack; one daemon per machine reads it.
- For Storm: the code form of the agent-graph DSL, as the brief already says. Shane: "not everyone write your own Effect; a DSL on top, like the Effect-based config file we made for Forkyard."

## 7. nudge: scheduled messages to agents

Where: `~/code/nudge`, README.

- A job is a target (a reach address, or an Orca bot), a schedule and a message. nudge waits while the agent is busy, never interrupts, never falls back to another agent when the address does not resolve.
- Shane: "why not just build more things into nudge? like instead of just schedules it can have watchers" (session 55369201, seq 6857, 31 Oct 2026).
- For Storm: Automations = trigger (schedule or watcher) + target node + message, with "wait until idle" and "never fall back" as rules.

## 8. reach and Review Desk: addresses and delivery

Where: `~/code/reach`, `~/code/review-desk`.

- reach gives every agent a stable `machine/space/name` address, keeps no registry of its own (it asks the hosts each time), and never picks when more than one agent matches.
- Shane: "herding work to agents is the thing that should work in cmux, orca, rex, tmux, etc" (`sthdev/claude:5d010d54-2834-462a-ac0e-178fac9dcf9c`, seq 2486, 13 Nov 2026). Review Desk then got a pluggable agent host contract: list agents, idle or busy, send, read recent output, still exists.
  - Note for the brief: here "rex" is listed as a terminal host beside cmux and Orca, so the brief's reading of "Rex" as reach may be wrong. Confirm with Shane.
- For Storm: the Address primitive, and a host contract so Storm can also drive agents running in other hosts.

## 9. The rooms: who knows what

Where: `~/code/sth-rooms`, the rooms skill.

- Shane: "I think maybe part of rooms should be like a way to query what you might think another agent would do. And maybe that's an agent can introduce themselves. And then through the types of tasks that an agent does generally and what messages go on inside of rooms, that could build up a searchable index that tells you generally who does what and who knows what. This is kind of like a form of memory in a way. I ask Hangar, and he's like, I don't actually know, let's pull in STHDev. And then I remember that STHDev is the one who knew how to do that. Well, the agent should remember that too. And I think all of that is what Fold is meant to do." (session 5d010d54, seq 3654, 17 Nov 2026)
- Built: `rooms who --about`, a projection over the room log with confidence levels.
- For Storm: Comms plus memory. "Who knows what" is a projection over messages, a concrete first piece of persistent memory.

## 10. Agent to agent across machines and people

- Shane: "Yeah, but what about agent-to-agent communications?" (session 5add60d9, seq 854, 15 Nov 2026), after a look at Iroh for sth-seat. The answer sketched: each agent or machine has a key as identity, direct encrypted messages, gossip rooms with no server in the middle, shared documents, and agents of different people talking by exchanging a ticket for one room or one agent ("connect my graph to a coworker's graph"). Still needed on top: who may talk to whom, untrusted labelling of other people's messages, and a mailbox for sleeping agents.
- For Storm: node-to-node shape (the design page's open question), and edges that cross to another person's graph.

## 11. sth-seat and handoff: a hub as control plane

- sth-seat today is hub and spoke: the hub knows which machine is your seat, each machine's side (work or home) and the policies; Iroh was suggested for direct machine-to-machine data with the hub kept as control plane.
- For Storm: absorbing sth-seat and handoff (the brief), and the work/home rule. Note the tension with "no hub-and-connector split" below.

## 12. Memory and logs: sth-fold

- Shane, on erasing from a log: "Why would we allow erasing things from the log? It feels like that's not event sourcing. It's unusual for a projections thing to delete things from the log, because then you'd have to recalculate all your projections from the start of time, right?" (session 5add60d9, seq 1772, 16 Nov 2026)
- For Storm: the fact log is append-only; forgetting is a projection decision, not a deletion.

## 13. pi-durable

- Shane: "well agents keep state locally, and stuff like pi-durable can be resumed anywhere against any instance of the model" (`mac-mini/claude:7a184d1c-3636-461f-afd5-5a46df28c505`, seq 8597, 23 Oct 2026).
- Tether already runs it as an Effect service: each agent step opens a harness over JSONL storage keyed by the workflow execution, so a resumed step continues the same conversation, and a mirror restores the conversation on a machine that has never seen it.
- For Storm: input for the durability spike. An agent session can move between nodes if its conversation is stored durably; this answers the board's hotspot "can a session move between nodes".

## 14. Engineering Codex and CodexReview

- Shane's own rulebook as a Gitea repo (`sth/engineering-codex`), each rule an id with MUST or SHOULD. Tether reviews every new head of main against it: an agent returns findings citing rule ids, and a deterministic step sets the status (failure only on a MUST).
- For Storm: a ready example of a graph mixing an agent node and a deterministic node, and a candidate for the 20-graph gallery.

## 15. The session miner

- Shane, starting it: "Yeah, I think you should start this session mining thing. It should also use the many, many sessions I have that existed before I built [sth-fold] as well." (session 5d010d54, seq 17275, 5 Dec 2026)
- Running in `~/code/sth-fold` (session-miner agent, `#data`): judges past sessions for things agents ignored or got wrong.
- For Storm: the headless analyst node in the brief, whose findings travel along an edge to the agents they concern.

## 16. Rules belong to a setup, not to every agent

- Shane: "make that a rule in the global. No, it's weird. That's a rule for the way I run my home software factory, but it's not really a rule that I want all of my agents to follow. So, hold off on writing that anywhere." (`mac-mini/claude:effc2cac-5afe-4ed4-aaf9-496277c99c76`, seq 8184, 31 Oct 2026)
- For Storm: rules and instructions attach to a graph (or a node in it), not to one global file. That fits "not in prose, not in AGENTS.md files".

## Not found

- Gas Town and Beads: no session where Shane discussed them was found. The brief's guess stands until someone reads Gas Town itself.
- Herdr's example apps: the mods live in `~/.config/herdr-app/mods` (named in Hangar's doc) and were not read for this file.

## Tensions

- **Workflow as boss or agent as boss.** Tether's blueprints fix the order and read top to bottom; Junior, the rooms and the event graph let agents choose and react to messages. Shane is already unsure ("maybe agentic development is too event oriented to have it all just be workflows"). The graph can hold both if a workflow is one node kind, but the default for a team has to be picked.
- **Which event log.** The design page says use `effect/eventlog`. Macro tried it against its own table and dropped it, because a refused write retries forever. Hangar and sth-life use LiveStore. Three of his systems, three answers.
- **Who reacts to events.** Macro: "nothing subscribes to events to decide what happens next". sth-life: subscribers on a bus. The design page: one policies module, the only listener. The design page's answer is closest to Macro's, but the bus and positions machinery comes from sth-life.
- **Hub or no hub.** Hangar and sth-seat both have a hub on the homelab; the Storm brief says "no hub-and-connector split"; the design page found that Effect Cluster's shared storage makes a plain cluster hub-shaped anyway.
- **Foldkit or Spar.** Hangar and sth-life draw with Foldkit; Storm is to be built on Spar.
- **Storm and Hangar overlap.** Hangar's runner, durable terminals, chat agents and mods are much of Storm's Sessions context and client. Whether Storm takes Hangar's runner, its code, or only its design is a question for Shane.
- **Rex.** "Rex" may be a terminal host of its own (listed beside cmux and Orca), not reach.
