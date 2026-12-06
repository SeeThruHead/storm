import * as Fake from "@storm/framework/Fake.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Duration, Effect, Layer, PubSub, Result, Schema, Stream, SubscriptionRef } from "effect"
import { Definition, Mapping, Processes, merge, slicesOf } from "./Definition.ts"
import { apply } from "./Edit.ts"
import type { Edit, EditRefused } from "./Edit.ts"
import type { Flow } from "./Flow.ts"
import { Graph } from "./Graph.ts"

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
    "storm-worker-3-dev": { _tag: "Terminal", in: "storm", owner: "storm-worker-3", display: "dev server" },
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
    { kind: "opens", from: "storm-workers", to: "storm-worker-3-dev" },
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
    { when: { kind: ["Human"] }, place: { sidebar: { as: "hidden" } } },
    { when: { kind: ["Terminal"] }, place: { sidebar: { as: "hidden" }, strip: { as: "attached" } } },
    { when: { kind: ["Window"] }, place: { sidebar: { as: "hidden" }, strip: { as: "hidden" } } },
    { when: { kind: ["Channel"] }, place: { sidebar: { as: "hidden" }, strip: { as: "board" } } }
  ]
}

export const researchArrives = Duration.seconds(16)

export const flowPeriod = Duration.seconds(20)

type Moment = (at: DateTime.Utc) => Flow

const node = (name: string) => NodeName.make(name)

const talks =
  (from: string, to: string, text: string): Moment =>
  (at) => ({
    _tag: "MessageSent",
    at,
    from: node(from),
    to: node(to),
    along: "talks",
    text
  })

export const flowCycle: ReadonlyArray<readonly [seconds: number, moment: Moment]> = [
  [1, talks("shane", "storm-pm", "Can the sidebar ship today?")],
  [3, talks("storm-pm", "storm-lead", "Shane wants the sidebar today")],
  [5, (at) => ({ _tag: "ItemEnqueued", at, queue: node("tickets"), item: "ST-140" })],
  [7, (at) => ({ _tag: "ItemTaken", at, queue: node("tickets"), by: node("storm-workers"), item: "ST-140" })],
  [11, (at) => ({ _tag: "MachineChanged", at, machine: node("pr"), from: "open", to: "review", subject: "PR 214" })],
  [
    14,
    (at) => ({
      _tag: "MessageSent",
      at,
      from: node("nightly"),
      to: node("storm-lead"),
      along: "wakes",
      text: "nightly check"
    })
  ],
  [17, (at) => ({ _tag: "NodeAsleep", at, node: node("homelab-worker") })],
  [19, (at) => ({ _tag: "MachineChanged", at, machine: node("pr"), from: "review", to: "merged", subject: "PR 214" })]
]

const nodesOf = (definition: Definition): ReadonlyArray<NodeName> => Object.keys(definition.nodes).map(node)

const changeOf = (edit: Edit): ReadonlyArray<Moment> => {
  switch (edit._tag) {
    case "AddNode":
      return [(at) => ({ _tag: "NodeUp", at, node: edit.name })]
    case "RemoveNode":
      return [(at) => ({ _tag: "NodeDown", at, node: edit.name })]
    case "Connect":
    case "Cut":
      return []
  }
}

export const layer = Layer.effect(
  Graph,
  Effect.gen(function* () {
    const first = yield* Schema.decodeUnknownEffect(Definition)(start).pipe(Effect.orDie)
    const grown = yield* Schema.decodeUnknownEffect(Definition)(research).pipe(Effect.orDie)
    const known = yield* Schema.decodeUnknownEffect(Processes)(processes).pipe(Effect.orDie)
    const placement = yield* Schema.decodeUnknownEffect(Mapping)(mapping).pipe(Effect.orDie)
    const current = yield* SubscriptionRef.make(first)
    const moving = yield* PubSub.unbounded<Flow>()

    const emit = (moments: ReadonlyArray<Moment>) =>
      Effect.flatMap(DateTime.now, (at) =>
        PubSub.publishAll(
          moving,
          moments.map((moment) => moment(at))
        )
      )

    const upMoments = nodesOf(grown).map((name): Moment => (at) => ({ _tag: "NodeUp", at, node: name }))

    yield* Fake.play([
      Fake.step(
        researchArrives,
        Effect.andThen(
          SubscriptionRef.update(current, (definition) => merge(definition, grown)),
          emit(upMoments)
        )
      )
    ])
    yield* Fake.cycle(
      flowPeriod,
      flowCycle.map(([seconds, moment]) => Fake.step(Duration.seconds(seconds), emit([moment])))
    )

    const rewire = Effect.fn("Graph.apply")(function* (edit: Edit) {
      const applied = yield* SubscriptionRef.modify(
        current,
        (definition): readonly [Result.Result<Definition, EditRefused>, Definition] =>
          Result.match(apply(definition, edit), {
            onFailure: (refused) => [Result.fail(refused), definition] as const,
            onSuccess: (next) => [Result.succeed(next), next] as const
          })
      )
      const next = yield* Effect.fromResult(applied)
      yield* emit(changeOf(edit))

      return next
    })

    return Graph.of({
      definition: SubscriptionRef.get(current),
      definitionChanges: SubscriptionRef.changes(current),
      slices: Effect.map(SubscriptionRef.get(current), (definition) => slicesOf(definition, known)),
      mapping: Effect.succeed(placement),
      processes: Effect.succeed(known),
      apply: rewire,
      flow: Stream.fromPubSub(moving)
    })
  })
)
