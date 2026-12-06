import * as Fake from "@storm/framework/Fake.ts"
import { Duration, Effect, Layer, Schema, SubscriptionRef } from "effect"
import { Graph, Mapping, Processes, merge, slicesOf } from "./Graph.ts"
import { Topology } from "./Topology.ts"

const slice = (display: string, extra: object = {}) => ({
  _tag: "Group",
  display,
  level: "slice",
  boundary: "home",
  ...extra
})
const agent = (group: string, role: string) => ({ _tag: "Agent", in: group, role })
const queue = (group: string, display: string) => ({ _tag: "Queue", in: group, display })

const start = {
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: slice("Storm"),
    "storm-pm": agent("storm", "PM"),
    "storm-lead": agent("storm", "lead"),
    "storm-workers": { _tag: "Pool", in: "storm", role: "worker", size: 3 },
    tickets: queue("storm", "tickets"),
    pr: { _tag: "Machine", in: "storm", display: "PR lifecycle" },
    nightly: { _tag: "Schedule", in: "storm", display: "nightly check", cron: "0 7 * * *" },
    homelab: slice("Homelab", { process: "lead-workers" }),
    "homelab-keeper": agent("homelab", "lead"),
    "homelab-worker": agent("homelab", "worker"),
    "homelab-queue": queue("homelab", "stack tasks"),
    media: slice("Media"),
    "media-pm": agent("media", "PM"),
    "media-encoder": agent("media", "worker"),
    "encode-queue": queue("media", "encode queue"),
    atlas: slice("Atlas", { boundary: "work", process: "chat-per-worktree" }),
    "wt-checkout-retry": agent("atlas", "worktree"),
    "wt-search-facets": agent("atlas", "worktree"),
    "wt-flaky-e2e": agent("atlas", "worktree"),
    beacon: slice("Beacon", { boundary: "work" }),
    "beacon-pm": agent("beacon", "PM"),
    "beacon-lead": agent("beacon", "lead"),
    "beacon-worker": agent("beacon", "worker"),
    "beacon-tickets": queue("beacon", "tickets"),
    "beacon-pr": { _tag: "Machine", in: "beacon", display: "PR lifecycle" }
  },
  edges: [
    { kind: "talks", from: "shane", to: "storm-pm" },
    { kind: "talks", from: "storm-pm", to: "storm-lead" },
    { kind: "spawns", from: "storm-lead", to: "storm-workers" },
    { kind: "takes", from: "storm-workers", to: "tickets" },
    { kind: "opens", from: "storm-workers", to: "pr" },
    { kind: "wakes", from: "nightly", to: "storm-lead" },
    { kind: "talks", from: "shane", to: "homelab-keeper" },
    { kind: "spawns", from: "homelab-keeper", to: "homelab-worker" },
    { kind: "talks", from: "shane", to: "media-pm" },
    { kind: "spawns", from: "media-pm", to: "media-encoder" },
    { kind: "talks", from: "shane", to: "wt-checkout-retry" },
    { kind: "talks", from: "shane", to: "wt-search-facets" },
    { kind: "talks", from: "shane", to: "wt-flaky-e2e" },
    { kind: "talks", from: "shane", to: "beacon-pm" },
    { kind: "talks", from: "beacon-pm", to: "beacon-lead" },
    { kind: "spawns", from: "beacon-lead", to: "beacon-worker" },
    { kind: "opens", from: "beacon-worker", to: "beacon-pr" }
  ]
}

const research = {
  nodes: {
    research: slice("Research"),
    "research-pm": agent("research", "PM"),
    "research-scout": agent("research", "worker"),
    "research-questions": queue("research", "open questions")
  },
  edges: [
    { kind: "talks", from: "shane", to: "research-pm" },
    { kind: "spawns", from: "research-pm", to: "research-scout" }
  ]
}

const processes = {
  fallback: "pm-preset",
  known: {
    "pm-preset": {
      name: "pm-preset",
      display: "PM preset",
      roles: ["PM", "lead", "worker"],
      chat: "PM",
      board: ["prs", "who", "queue"],
      who: "Who has what"
    },
    "lead-workers": {
      name: "lead-workers",
      display: "lead and workers",
      roles: ["lead", "worker"],
      chat: "lead",
      board: ["who", "queue"],
      who: "Who has what"
    },
    "chat-per-worktree": {
      name: "chat-per-worktree",
      display: "a chat per worktree",
      roles: ["worktree"],
      chat: "worktree",
      board: ["prs", "who"],
      who: "Worktrees"
    }
  }
}

const mapping = {
  name: "Slices only",
  rules: [
    { when: { level: "slice" }, place: { sidebar: { as: "entry", rollup: "running" } } },
    {
      when: { under: "slice", kind: ["Agent", "Pool"] },
      place: { sidebar: { as: "rollup" }, strip: { as: "card", size: "short" } }
    },
    { when: { kind: ["Queue", "Machine", "Schedule"] }, place: { sidebar: { as: "hidden" }, strip: { as: "board" } } },
    { when: { kind: ["Human"] }, place: { sidebar: { as: "hidden" } } }
  ]
}

export const researchArrives = Duration.seconds(16)

export const layer = Layer.effect(
  Topology,
  Effect.gen(function* () {
    const first = yield* Schema.decodeUnknownEffect(Graph)(start).pipe(Effect.orDie)
    const grown = yield* Schema.decodeUnknownEffect(Graph)(research).pipe(Effect.orDie)
    const known = yield* Schema.decodeUnknownEffect(Processes)(processes).pipe(Effect.orDie)
    const placement = yield* Schema.decodeUnknownEffect(Mapping)(mapping).pipe(Effect.orDie)
    const current = yield* SubscriptionRef.make(first)

    yield* Fake.play([
      Fake.step(
        researchArrives,
        SubscriptionRef.update(current, (graph) => merge(graph, grown))
      )
    ])

    return Topology.of({
      graph: SubscriptionRef.get(current),
      graphChanges: SubscriptionRef.changes(current),
      slices: Effect.map(SubscriptionRef.get(current), (graph) => slicesOf(graph, known)),
      mapping: Effect.succeed(placement)
    })
  })
)
