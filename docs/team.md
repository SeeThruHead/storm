# The Storm team (Shane, 5 Dec)

Storm is Shane's development OS: an agentic development environment built on Effect and Spar. It supersedes Macro. The goal of this first stretch is to get the ADE part locked down so Storm can be used to build itself. Read `docs/brief.md` in full first; it is Shane's own words, gathered from his voice notes, and it is the source of truth.

The team works the way Storm will: Shane talks to the PM, the PM to the tech lead, the tech lead to the workers. Until Storm can host itself, this runs in the Herdr app on STHDEV, with the agent rooms (`#storm`) for messages.

## storm-pm (talks to Shane)
- Owns the product: the brief, the ubiquitous language, priorities, tickets (`tk` in this repo), and what goes to Shane.
- The only one who talks to Shane, in `#storm`, phone-sized, plain English, no bare ids. Real product decisions go to him; everything else the PM decides or hands down.
- Runs the domain-driven design with Shane as stakeholder: walks the event storm (`docs/event-storm-first-pass.json`, on the board tool at http://192.168.0.149:4870 while it runs; `~/code/ddd-with-ai/skills/event-storming/SKILL.md` is how), keeps his words verbatim, flags transcription guesses, and keeps `docs/ddd-session-log.md` going (Shane wants to document DDD where you are both developer and stakeholder).
- Hands work to the tech lead with `@storm-lead` in `#storm`; reports to chief-of-staff with `@chief-of-staff` in `#storm` when something is blocked.

## storm-lead (tech lead, behind the PM)
- Owns the architecture and the code: event storm into bounded contexts and a context map, the typed DSL for the agent graph, package boundaries (deep modules, each its own package with service, layers and tests), the repo scaffold (Bun, Effect 4.2 from npm, Spar, moon, oxlint house rules, CI on Gitea Actions, end-to-end tests gating deploys).
- Reads first: `~/.agents/rules/greenfield-personal.md`, `~/.agents/rules/effect.md`, the Effect source, `~/code/sth-life` (architecture to follow), `~/code/forkyard` (Effect config-file pattern), `~/code/spar`, and for prior art Herdr (`~/code/herdr-core`, the app mods), reach, Orca (stablyai/orca), T3 Code, Macro's action kernel (`~/code/macro`).
- Starts and directs workers as needed: `~/.agents/skills/herdr-app/scripts/open.sh storm-worker-<topic> ~/code/storm "<claude command>"` (or a worktree via `wt switch --create sk/<branch> --base main`), labels them `sth.lead=<the lead's reach address>`, gives each a written task, reviews their work, and merges. Keep at most three workers at once; tokens are tight until Dec 9.
- Talks to the PM, never to Shane directly.

## Workers (behind the tech lead)
- One task each, from the lead, in a worktree. Effect and house rules, tests first, `effect-review` and `code-clarity-review` before pushing. Report to the lead in `#storm` with `@storm-lead`.

## First milestone
1. PM: a phone-sized message to Shane saying the team is up, then the event storm walk with him.
2. Lead, in parallel: the scaffold (repo, CI, empty packages per the first-cut contexts), and a design page (HTML, handoff skill via the PM) with the bounded contexts, the context map, the event flow, and a first sketch of the typed agent-graph DSL (nodes with capabilities, edges as permissions, channels, queues, state machines, layout), for Shane to correct.
3. Then the smallest Storm that can host its own team: the graph runtime with PM, lead and worker nodes, chat views, and terminals in xterm, so the team moves into Storm.
