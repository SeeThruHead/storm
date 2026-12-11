import * as Performance from "@storm/framework/Performance.ts"
import * as Fake from "@storm/framework/Fake.ts"
import { MessageId, NodeName, generateId } from "@storm/kernel/Ids.ts"
import {
  Array as Arr,
  DateTime,
  Duration,
  Effect,
  HashSet,
  Layer,
  Option,
  PubSub,
  Ref,
  Result,
  Schema,
  Stream,
  SubscriptionRef
} from "effect"
import { SecureRandom } from "effect/crypto"
import { type Boundary, Definition, Level, Node, ProcessName, Role, merge, slicesOf } from "./Definition.ts"
import type { Mapping } from "./Definition.ts"
import { Edit, applyAll } from "./Edit.ts"
import type { EditRefused } from "./Edit.ts"
import { Flow } from "./Flow.ts"
import { everyTime, Graph } from "./Graph.ts"
import type { EachEdge } from "./Graph.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { NotAWindow, Unconnected, hopName, signedBy } from "./NodeKind.ts"
import { markedEvent, recordedEvent, taxonomyOf } from "./Taxonomy.ts"
import type { MarkRequest } from "./Taxonomy.ts"
import { EventKind, decisionKind } from "./Events.ts"
import * as Preset from "./Preset.ts"
import type { NewEvent } from "./Events.ts"
import type { Message } from "./NodeKind.ts"
import { hops } from "./Route.ts"
import * as Recent from "./Recent.ts"
import * as Waiting from "./Waiting.ts"
import type { Hop } from "./Route.ts"
import { mapping, processes } from "./Defaults.ts"

const riskKind = EventKind.make("risk")

const eventsAbout = (message: Message): ReadonlyArray<NewEvent> => [
  {
    kind: decisionKind,
    text: `Answer "${message.text}" in the chat before passing it on`,
    why: "Shane is waiting in the window",
    alternatives: ["Pass it straight to the lead and answer later"]
  },
  ...(/risk/i.test(message.text) ? [{ kind: riskKind, text: `This could slip: ${message.text}` }] : [])
]

const node = (name: string) => NodeName.make(name)

const kindAt =
  (kind: Node["_tag"]) =>
  (definition: Definition, name: NodeName): boolean =>
    Option.exists(Option.fromNullishOr(definition.nodes[name]), Node.isAnyOf([kind]))

const isAgentAt = kindAt("Agent")

const isWindowAt = kindAt("Window")

const isQueueAt = kindAt("Queue")

type SliceSettings = { readonly boundary?: Boundary; readonly process?: string }

const slice = (display: string, settings: SliceSettings = {}) =>
  Node.cases.Group.make({
    display,
    level: Level.make("slice"),
    boundary: settings.boundary ?? "home",
    ...(settings.process === undefined ? {} : { process: ProcessName.make(settings.process) })
  })

const placedIn = (group: string) => ({ in: node(group) })
const agent = (group: string, role: string) => Node.cases.Agent.make({ ...placedIn(group), role: Role.make(role) })
const queue = (group: string, display: string) => Node.cases.Queue.make({ ...placedIn(group), display })
const machine = (group: string, display: string) => Node.cases.Machine.make({ ...placedIn(group), display })
const windowIn = (group: string) => Node.cases.Window.make({ ...placedIn(group), owner: node("shane") })

const start = {
  nodes: {
    shane: Node.cases.Human.make({ display: "Shane" }),
    storm: slice("Storm"),
    "storm-pm": agent("storm", "PM"),
    "storm-lead": agent("storm", "lead"),
    "storm-workers": Node.cases.Pool.make({ ...placedIn("storm"), role: Role.make("worker"), size: 3 }),
    "storm-window": windowIn("storm"),
    "storm-queue": queue("storm", "tickets"),
    pr: machine("storm", "PR lifecycle"),
    nightly: Node.cases.Schedule.make({ ...placedIn("storm"), display: "nightly check", cron: "0 7 * * *" }),
    "storm-worker-3-dev": Node.cases.Terminal.make({
      ...placedIn("storm"),
      owner: node("storm-workers"),
      display: "dev server"
    }),
    homelab: slice("Homelab", { process: "lead-workers" }),
    "homelab-keeper": agent("homelab", "lead"),
    "homelab-worker": agent("homelab", "worker"),
    "homelab-queue": queue("homelab", "stack tasks"),
    "homelab-window": windowIn("homelab"),
    media: slice("Media"),
    "media-pm": agent("media", "PM"),
    "media-encoder": agent("media", "worker"),
    "encode-queue": queue("media", "encode queue"),
    "media-window": windowIn("media"),
    atlas: slice("Atlas", { boundary: "work", process: "chat-per-worktree" }),
    "wt-checkout-retry": agent("atlas", "worktree"),
    "wt-search-facets": agent("atlas", "worktree"),
    "wt-flaky-e2e": agent("atlas", "worktree"),
    beacon: slice("Beacon", { boundary: "work" }),
    "beacon-pm": agent("beacon", "PM"),
    "beacon-lead": agent("beacon", "lead"),
    "beacon-worker": agent("beacon", "worker"),
    "beacon-tickets": queue("beacon", "tickets"),
    "beacon-pr": machine("beacon", "PR lifecycle"),
    "beacon-window": windowIn("beacon")
  },
  edges: [
    { kind: "talks", from: "shane", to: "storm-pm" },
    { kind: "talks", from: "storm-pm", to: "storm-lead" },
    { kind: "spawns", from: "storm-lead", to: "storm-workers" },
    { kind: "takes", from: "storm-workers", to: "storm-queue" },
    { kind: "talks", from: "storm-lead", to: "storm-queue" },
    { kind: "talks", from: "storm-window", to: "storm-pm" },
    { kind: "talks", from: "homelab-window", to: "homelab-keeper" },
    { kind: "talks", from: "media-window", to: "media-pm" },
    { kind: "talks", from: "beacon-window", to: "beacon-pm" },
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
  ],
  events: {
    ...Preset.events,
    risk: {
      label: "Risk",
      description: "Something an agent thinks could go wrong, raised before it does.",
      emittedBy: ["Agent"],
      marks: ["watching", "handled"]
    }
  }
}

const research = {
  nodes: {
    research: slice("Research"),
    "research-pm": agent("research", "PM"),
    "research-scout": agent("research", "worker"),
    "research-questions": queue("research", "open questions"),
    "research-window": windowIn("research")
  },
  edges: [
    { kind: "talks", from: "shane", to: "research-pm" },
    { kind: "spawns", from: "research-pm", to: "research-scout" },
    { kind: "talks", from: "research-window", to: "research-pm" }
  ]
}

export const researchArrives = Duration.seconds(16)

export const flowPeriod = Duration.seconds(20)

export const answerDelay = Duration.seconds(1)

export const slowText = "Take your time"

export const slowSend = Duration.millis(600)

const dawdle = (text: string) => (text.startsWith(slowText) ? Effect.sleep(slowSend) : Effect.void)

const isOnward = (definition: Definition, message: Message, hop: Hop): boolean =>
  hop.along === "talks" && hop.to !== message.from && isAgentAt(definition, hop.to)

type Moment = (at: DateTime.Utc) => Flow

const talks =
  (from: string, to: string, text: string): Moment =>
  (at) =>
    Flow.cases.MessageSent.make({ at, from: node(from), to: node(to), along: "talks", text })

export const flowCycle: ReadonlyArray<readonly [seconds: number, moment: Moment]> = [
  [1, talks("shane", "storm-pm", "Can the sidebar ship today?")],
  [3, talks("storm-pm", "storm-lead", "Shane wants the sidebar today")],
  [5, (at) => Flow.cases.ItemEnqueued.make({ at, queue: node("storm-queue"), item: "ST-140" })],
  [7, (at) => Flow.cases.ItemTaken.make({ at, queue: node("storm-queue"), by: node("storm-workers"), item: "ST-140" })],
  [
    11,
    (at) => Flow.cases.MachineChanged.make({ at, machine: node("pr"), from: "open", to: "review", subject: "PR 214" })
  ],
  [
    14,
    (at) =>
      Flow.cases.MessageSent.make({
        at,
        from: node("nightly"),
        to: node("storm-lead"),
        along: "wakes",
        text: "nightly check"
      })
  ],
  [17, (at) => Flow.cases.NodeAsleep.make({ at, node: node("homelab-worker") })],
  [
    19,
    (at) => Flow.cases.MachineChanged.make({ at, machine: node("pr"), from: "review", to: "merged", subject: "PR 214" })
  ]
]

const nodesOf = (definition: Definition): ReadonlyArray<NodeName> => Object.keys(definition.nodes).map(node)

const agentsOf = (definition: Definition): ReadonlyArray<NodeName> =>
  nodesOf(definition).filter((name) => isAgentAt(definition, name))

const isGone = Flow.isAnyOf(["NodeAsleep", "NodeDown"])

const stillAwake = (awake: HashSet.HashSet<NodeName>, flow: Flow): HashSet.HashSet<NodeName> =>
  isGone(flow) ? HashSet.remove(awake, flow.node) : awake

const noMoments = (): ReadonlyArray<Moment> => []

const changeOf = Edit.match({
  AddNode: (add): ReadonlyArray<Moment> => [(at) => Flow.cases.NodeUp.make({ at, node: add.name })],
  RemoveNode: (remove): ReadonlyArray<Moment> => [(at) => Flow.cases.NodeDown.make({ at, node: remove.name })],
  Connect: noMoments,
  Cut: noMoments,
  ChangeNode: noMoments
})

export const layer = Layer.effect(
  Graph,
  Effect.gen(function* () {
    const first = yield* Schema.decodeUnknownEffect(Definition)(start).pipe(Effect.orDie)
    const grown = yield* Schema.decodeUnknownEffect(Definition)(research).pipe(Effect.orDie)
    const known = processes
    const placement = mapping
    const current = yield* SubscriptionRef.make(first)
    const moving = yield* PubSub.unbounded<Flow>()

    const mark = Effect.fnUntraced(function* (request: MarkRequest, by: Actor) {
      const definition = yield* SubscriptionRef.get(current)
      const marked = yield* markedEvent(definition, request, by)
      yield* PubSub.publish(moving, marked)

      return marked
    })

    const waiting = yield* Ref.make(Waiting.none)
    const recent = yield* Ref.make(Recent.none)
    const awake = yield* Ref.make(HashSet.fromIterable(agentsOf(first)))
    yield* Stream.fromPubSub(moving).pipe(
      Stream.runForEach((flow) =>
        Effect.all([
          Ref.update(waiting, (now) => Waiting.step(now, flow)),
          Ref.update(recent, (now) => Recent.step(now, flow)),
          Ref.update(awake, (now) => stillAwake(now, flow))
        ])
      ),
      Effect.forkScoped({ startImmediately: true })
    )

    const emit = (moments: ReadonlyArray<Moment>) =>
      Effect.flatMap(DateTime.now, (at) =>
        PubSub.publishAll(
          moving,
          moments.map((moment) => moment(at))
        )
      )

    const upMoments = nodesOf(grown).map(
      (name): Moment =>
        (at) =>
          Flow.cases.NodeUp.make({ at, node: name })
    )

    yield* Fake.play([
      Fake.step(
        researchArrives,
        Effect.andThen(
          SubscriptionRef.update(current, (definition) => merge(definition, grown)).pipe(
            Effect.andThen(Ref.update(awake, (now) => HashSet.union(now, HashSet.fromIterable(agentsOf(grown)))))
          ),
          emit(upMoments)
        )
      )
    ])
    yield* Fake.cycle(
      flowPeriod,
      flowCycle.map(([seconds, moment]) => Fake.step(Duration.seconds(seconds), emit([moment])))
    )

    const scope = yield* Effect.scope
    const random = yield* SecureRandom.SecureRandom
    const newMessageId = generateId(MessageId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))

    const letter = Effect.fnUntraced(function* (from: NodeName, hop: Hop, text: string, sender?: Actor) {
      const id = yield* newMessageId
      const at = yield* DateTime.now
      const signed = signedBy(sender)
      const message: Message = { id, from, to: hop.to, along: hop.along, at, text, ...signed }
      yield* PubSub.publish(
        moving,
        Flow.cases.MessageSent.make({ at, from, to: hop.to, along: hop.along, text, id, ...signed })
      )

      return message
    })

    const decideOn = Effect.fnUntraced(function* (definition: Definition, message: Message) {
      if (!isWindowAt(definition, message.from)) return

      const recorded = yield* Effect.forEach(eventsAbout(message), (event) =>
        recordedEvent(definition, message.to, event).pipe(
          Effect.provideService(SecureRandom.SecureRandom, random),
          Effect.option
        )
      )

      yield* Effect.forEach(recorded.flatMap(Option.toArray), (event) => PubSub.publish(moving, event))
    })

    const opened = Effect.fnUntraced(function* (message: Message) {
      const at = yield* DateTime.now
      yield* PubSub.publish(moving, Flow.cases.LetterOpened.make({ at, id: message.id, node: message.to }))
      yield* Performance.arrived("hop", hopName(message), message.id, message.at)
    })

    const openedIfAwake = Effect.fnUntraced(function* (message: Message) {
      const now = yield* Ref.get(awake)

      if (HashSet.has(now, message.to)) yield* opened(message)
    })

    const passOn = Effect.fnUntraced(function* (definition: Definition, message: Message) {
      yield* Performance.departed("hop", hopName(message), message.id, message.at)
      yield* decideOn(definition, message)
      yield* opened(message)
      yield* Effect.sleep(answerDelay).pipe(
        Effect.andThen(letter(message.to, { to: message.from, along: message.along }, `Got it: ${message.text}`)),
        Performance.timed("turn", message.to)
      )
      const onward = hops(definition, message.to).filter((hop) => isOnward(definition, message, hop))
      yield* Effect.sleep(answerDelay)
      const forwarded = yield* Effect.forEach(onward, (hop) => letter(message.to, hop, message.text))
      yield* Effect.forEach(forwarded, openedIfAwake)
      yield* Effect.sleep(answerDelay)
      yield* Effect.forEach(forwarded, (sent) => enqueueFrom(definition, sent))
    })

    const enqueueFrom = Effect.fnUntraced(function* (definition: Definition, message: Message) {
      const queues = hops(definition, message.to).filter((hop) => isQueueAt(definition, hop.to))
      const at = yield* DateTime.now
      yield* Effect.forEach(queues, (hop) =>
        Effect.flatMap(newMessageId, (id) =>
          PubSub.publish(moving, Flow.cases.ItemEnqueued.make({ at, queue: hop.to, item: message.text, id }))
        )
      )
    })

    const sendFromWindow = Effect.fn("Graph.sendFromWindow")(function* <E = never, R = never>(
      window: NodeName,
      text: string,
      sender: Actor,
      eachEdge: EachEdge<E, R> = everyTime
    ) {
      const definition = yield* SubscriptionRef.get(current)

      if (!isWindowAt(definition, window)) return yield* new NotAWindow({ node: window })
      const outward = hops(definition, window)

      if (!Arr.isReadonlyArrayNonEmpty(outward)) return yield* new Unconnected({ window })
      yield* dawdle(text)
      const sent = yield* Effect.forEach(outward, (hop) => eachEdge(hop, letter(window, hop, text, sender)))
      yield* Effect.forEach(sent, (message) => Effect.forkIn(passOn(definition, message), scope))

      return sent
    })

    const sendFromWindowTo = Effect.fn("Graph.sendFromWindowTo")(function* (
      window: NodeName,
      to: NodeName,
      text: string,
      sender: Actor
    ) {
      const definition = yield* SubscriptionRef.get(current)

      if (!isWindowAt(definition, window)) return yield* new NotAWindow({ node: window })

      const hop = yield* Effect.fromOption(Arr.findFirst(hops(definition, window), (one) => one.to === to)).pipe(
        Effect.mapError(() => new Unconnected({ window }))
      )

      const sent = yield* letter(window, hop, text, sender)
      yield* Effect.forkIn(passOn(definition, sent), scope)

      return sent
    })

    const rewireAll = Effect.fn("Graph.applyAll")(function* (edits: Arr.NonEmptyReadonlyArray<Edit>) {
      const applied = yield* SubscriptionRef.modify(
        current,
        (definition): readonly [Result.Result<Definition, EditRefused>, Definition] =>
          Result.match(applyAll(definition, edits), {
            onFailure: (refused) => [Result.fail(refused), definition] as const,
            onSuccess: (next) => [Result.succeed(next), next] as const
          })
      )

      const next = yield* Effect.fromResult(applied)
      yield* emit(edits.flatMap(changeOf))

      return next
    })

    const placed = yield* SubscriptionRef.make(placement)
    const setMapping = (next: Mapping) => Effect.as(SubscriptionRef.set(placed, next), next)

    return Graph.of({
      definition: SubscriptionRef.get(current),
      definitionChanges: SubscriptionRef.changes(current),
      slices: Effect.map(SubscriptionRef.get(current), (definition) => slicesOf(definition, known)),
      mapping: SubscriptionRef.get(placed),
      mappingChanges: SubscriptionRef.changes(placed),
      setMapping,
      processes: Effect.succeed(known),
      apply: (edit: Edit) => rewireAll([edit]),
      applyAll: rewireAll,
      flow: Stream.fromPubSub(moving),
      waitingAt: (name: NodeName) => Effect.map(Ref.get(waiting), (now) => Waiting.at(now, name)),
      unopened: Effect.map(Ref.get(waiting), Waiting.unopened),
      recentMessages: Effect.map(Effect.all([Ref.get(recent), Ref.get(waiting)]), ([last, now]) =>
        Recent.withUnopened(last, Waiting.unopened(now))
      ),
      sendFromWindow,
      sendFromWindowTo,
      taxonomy: Effect.map(SubscriptionRef.get(current), taxonomyOf),
      record: (emitter, event) =>
        SubscriptionRef.get(current).pipe(
          Effect.flatMap((definition) => recordedEvent(definition, emitter, event)),
          Effect.provideService(SecureRandom.SecureRandom, random),
          Effect.tap((recorded) => PubSub.publish(moving, recorded))
        ),
      mark
    })
  })
).pipe(Layer.provide(SecureRandom.layerWebCrypto))
