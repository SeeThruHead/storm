# Moving the Storm team into Storm

The full team graph is `apps/storm/graph.team.json`. The deploy does not use it yet: the user service leaves `STORM_GRAPH` unset, so it runs `apps/storm/graph.json` (Shane's window and storm-pm only). Nothing below happens until Shane says go.

## The team graph

- storm-pm talks to Shane's window and to storm-lead. It is the only node wired to the window.
- storm-lead talks to storm-pm, puts work on storm-queue, and can spawn the three workers.
- storm-worker-1, -2 and -3 take from storm-queue and report to storm-lead.
- Everyone talks in storm-room.

This is Shane's preset (`packages/graph/src/Preset.ts`). The only difference is that the preset's pool of three workers is three named Agent nodes, because a Pool node holds no brief or working folder. Each agent's brief comes from `docs/team.md`. `apps/storm/src/server/TeamGraph.test.ts` checks the wiring against the preset, the briefs and worktrees, and that the real composition boots on this graph.

## Going live

1. Make each agent's worktree from a fresh `origin/main`, with worktrunk, in `~/code/storm`. storm-pm's already exists.

   ```
   wt switch --create sk/agent-storm-lead --base origin/main
   wt switch --create sk/agent-storm-worker-1 --base origin/main
   wt switch --create sk/agent-storm-worker-2 --base origin/main
   wt switch --create sk/agent-storm-worker-3 --base origin/main
   ```

   Each lands at `~/.herdr/worktrees/storm/sk-agent-<name>`, the `workdir` in the graph.

2. Point the service at the team graph with a drop-in, so the tracked unit stays as it is:

   ```
   systemctl --user edit storm
   ```

   ```
   [Service]
   Environment=STORM_GRAPH=%h/deploy/storm/apps/storm/graph.team.json
   ```

3. `systemctl --user restart storm`, then open it from the Mac with `sth-seat open http://localhost:4310/`. The sidebar shows the five agents asleep in the Storm slice.

## Going back

Remove the drop-in (`systemctl --user revert storm`) and restart. Each graph edit in the fact log names the graph it was made on (`graph.team.json` has the id `storm-team`; `graph.json` has none, which reads as `default`, as do edits logged before edits were keyed). Each start builds the graph from the file and replays only that graph's edits. So going back brings `graph.json` back exactly as it was left, and switching to the team graph again brings back the team graph with its own edits.
