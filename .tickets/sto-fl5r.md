---
id: sto-fl5r
status: closed
deps: [sto-lyc1, sto-2vvu, sto-k2yx]
links: []
created: 2026-12-06T04:44:28Z
type: task
priority: 0
assignee: storm-lead
parent: sto-5jk5
tags: [client, shell, prototype]
---
# Config-driven shell: slices, team cards, left to right, Ctrl+A keys

The screen assembled from config from day one: a layout and mapping value (Schema) decides what each graph level becomes (sidebar entry, card, panel, page). Slices sidebar with roll-ups, team cards across the top, the right panel following the selected agent, footer pages (Inbox, Timeline, Graph, Settings, Search), fixed header and strip heights. Ctrl+A prefix with a Herdr-style popup of next keys; every action by keyboard and by composer command.

## Acceptance Criteria

Changing the config value changes the screen with no code change (a test swaps two configs); left-to-right and fixed edges asserted in e2e; Ctrl+A popup journey in Gherkin.


## Configurability level (storm-lead, from Shane via PM)
Build level 2 only, without closing the door on level 3 (see the design page's four levels). The shell reads a layout value (Schema, saved as JSON): named slots (sidebar, top strip, main, right panel, footer pages), each filled by a registered built-in view with Schema options, plus the graph mapping. Every screen is a registered view; a view receives the graph, the live state and its options through one interface, so a mod later is one more registry entry. Do not build mod loading, sandboxing or settings beyond what level 2 needs until Shane chooses.

## Correction (Shane, via PM): three knobs, not levels
Supersedes the level note above. Build now: (1) Layout: named slots the user can rearrange, resize (widths) and delete entirely, from a layout value (Schema, saved as JSON). (2) Tagging the architecture: the graph mapping moves agents and things between slots and components. Later, when Shane says go: (3) mods. Shape for it now: **the layout itself is a registered, replaceable component** (the built-in one reads the layout value), so a mod can swap the whole layout; every screen is a registered view with Schema options, receiving the graph, live state and options through one interface. No mod loading yet.

## One component model (Shane, via PM; refines the note above)
Built-ins and mods are the same thing: smart components that compose. One component model in the client: the root is a layout component (the built-in one reads the layout value); slots hold components; every built-in screen is a component registered through the same registry a mod would use; each component receives the graph, live state and its Schema options through one interface, and may hold other components. Nothing in the shell may special-case built-ins. Test: a layout that holds a single component filling the whole screen works, and a component that holds other components works. Mod loading still waits for Shane.

## The component SDK (Shane, via PM)
Every component, built in or not, gets one SDK and nothing else (see the design page sketch):
- `sdk.actions.call(action, payload)`: server actions, from the same framework Action definitions that give RPC, CLI and MCP.
- `sdk.commands.run(command, args)`: client commands (open pane, focus agent, switch slice). Keys, voice names and composer commands dispatch the same commands.
- `sdk.live.select(selector)`: reactive reads of the graph, mapping, viewer and each context's live projections.
- Events: built-in Storm events and component-declared events (each with a Schema, listed in `publishes`) on one client bus; `sdk.events.publish`, and subscribe by naming publisher and event. Payloads are decoded at the bus.
Built-in screens may use only the SDK: no import of a store, client or service behind it. Tests: one component publishes a custom event and another reacts to it; a built-in screen works when given only the SDK.
