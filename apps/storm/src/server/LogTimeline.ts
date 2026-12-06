import type { Definition } from "@storm/graph/Definition.ts"
import { Edit } from "@storm/graph/Edit.ts"
import { Flow, flowKind } from "@storm/graph/Flow.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { EditMade, MappingSet, editKind, editMadeKind, mappingSetKind } from "@storm/graph/GraphFacts.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { FactId, generateId } from "@storm/kernel/Ids.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { MessageId, TerminalId } from "@storm/kernel/Ids.ts"
import type { Ref } from "@storm/kernel/Ref.ts"
import { start } from "@storm/primitives/Fact.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { LetterBegun, SessionStarted, letterBegun, sessionStarted } from "@storm/sessions/agent/FactLedger.ts"
import { matches } from "@storm/timeline/Fact.ts"
import { EventKindName } from "@storm/timeline/Fact.ts"
import type { EventDetail, Fact, FactFilter, MarkDetail, ShownKind } from "@storm/timeline/Fact.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { Chunk, Context, Effect, HashSet, Layer, Option, PubSub, Ref as Cell, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { asPerson, peopleIn } from "./People.ts"
import {
  TerminalFact,
  TerminalStartFailure,
  terminalStartFailed,
  terminalStarted,
  terminalStopped
} from "./TerminalFacts.ts"

export class LogSource extends Context.Service<
  LogSource,
  { readonly past: Effect.Effect<ReadonlyArray<NewFact>>; readonly live: Stream.Stream<NewFact> }
>()("storm/server/LogSource") {}

const parentOf = (definition: Definition, name: NodeName): Option.Option<NodeName> => {
  const node = definition.nodes[name]
  if (node === undefined || node._tag === "Human") return Option.none()
  return Option.fromNullishOr(node.in)
}

const isSliceNode = (definition: Definition, name: NodeName): boolean => {
  const node = definition.nodes[name]
  return node !== undefined && node._tag === "Group" && node.level === "slice"
}

export const sliceOf = (definition: Definition, name: NodeName, seen: ReadonlyArray<NodeName> = []): NodeName => {
  if (isSliceNode(definition, name)) return name
  return Option.match(parentOf(definition, name), {
    onNone: () => name,
    onSome: (parent) => (seen.includes(parent) ? name : sliceOf(definition, parent, [...seen, name]))
  })
}

type Said = {
  readonly actor: Actor
  readonly about: Option.Option<NodeName>
  readonly kind: ShownKind
  readonly text: string
  readonly ref: Option.Option<Ref>
  readonly event?: EventDetail
  readonly marked?: MarkDetail
}

const byNode = (node: NodeName, kind: ShownKind, text: string, ref: Option.Option<Ref> = Option.none()): Said => ({
  actor: { _tag: "Node", node },
  about: Option.some(node),
  kind,
  text,
  ref
})

const message = (id: MessageId | undefined, from: NodeName, to: NodeName): Option.Option<Ref> =>
  Option.map(Option.fromNullishOr(id), (found) => ({ _tag: "MessageRef", id: found, from, to }))

const sentMessage = (flow: Extract<Flow, { readonly _tag: "MessageSent" }>): Said => {
  const ref = message(flow.id, flow.from, flow.to)
  if (flow.sender === undefined) return byNode(flow.from, "message", `to ${flow.to}: ${flow.text}`, ref)

  return {
    ...byNode(flow.from, "message", `through ${flow.from} to ${flow.to}: ${flow.text}`, ref),
    actor: flow.sender
  }
}

const forced = (flow: Extract<Flow, { _tag: "ItemReleased" }>): string =>
  flow.by === flow.holder ? "" : `, taking it from ${flow.holder}`

const releasedText = (flow: Extract<Flow, { _tag: "ItemReleased" }>): string =>
  `put ${flow.item} back in ${flow.queue}${forced(flow)}`

const saidOfFlow = (flow: Flow): Said => {
  switch (flow._tag) {
    case "MessageSent":
      return sentMessage(flow)
    case "ItemEnqueued":
      return byNode(flow.queue, "queue", `enqueued ${flow.item}`)
    case "ItemTaken":
      return byNode(flow.by, "queue", `took ${flow.item} from ${flow.queue}`)
    case "ItemReleased":
      return byNode(flow.by, "queue", releasedText(flow))
    case "MachineChanged":
      return byNode(flow.machine, "node", `${flow.subject}: ${flow.from} to ${flow.to}`)
    case "NodeUp":
      return byNode(flow.node, "node", "came up")
    case "NodeAsleep":
      return byNode(flow.node, "node", "fell asleep")
    case "NodeDown":
      return byNode(flow.node, "node", "went down")
    case "MessageDeadLettered":
      return byNode(
        flow.to,
        "error",
        `gave up on a message from ${flow.from} after ${flow.attempts} tries: ${flow.text}`,
        message(flow.id, flow.from, flow.to)
      )
    case "EventRecorded":
      return {
        ...byNode(flow.node, EventKindName.make(flow.kind), flow.text),
        event: {
          id: flow.id,
          ...(flow.why === undefined ? {} : { why: flow.why }),
          ...(flow.alternatives === undefined ? {} : { alternatives: flow.alternatives })
        }
      }
    case "EventMarked":
      return {
        actor: flow.by,
        about: Option.none(),
        kind: "mark",
        text: flow.note === undefined ? `marked ${flow.mark}` : `marked ${flow.mark}: ${flow.note}`,
        ref: Option.none(),
        marked: {
          event: flow.event,
          kind: EventKindName.make(flow.kind),
          mark: flow.mark,
          ...(flow.note === undefined ? {} : { note: flow.note })
        }
      }
    case "MessageResent":
      return byNode(flow.to, "message", "a parked message was sent again")
    case "LetterOpened":
      return byNode(flow.node, "message", "opened a letter")
    case "MessageUndelivered":
      return byNode(flow.to, "error", `did not take a message: ${flow.reason}`)
  }
}

const theGraph: Actor = { _tag: "System", name: "graph" }

const saidOfEdit = (edit: Edit, actor: Actor = theGraph): Said => {
  const about = (node: NodeName, text: string): Said => ({
    actor,
    about: Option.some(node),
    kind: "node",
    text,
    ref: Option.none()
  })
  switch (edit._tag) {
    case "AddNode":
      return about(edit.name, `added ${edit.name}`)
    case "RemoveNode":
      return about(edit.name, `removed ${edit.name}`)
    case "Connect":
      return about(edit.edge.from, `connected ${edit.edge.from} to ${edit.edge.to} (${edit.edge.kind})`)
    case "Cut":
      return about(edit.edge.from, `cut ${edit.edge.from} from ${edit.edge.to} (${edit.edge.kind})`)
    case "ChangeNode":
      return about(edit.name, `changed ${edit.name}`)
  }
}

const saidOfMapping = ({ mapping, by }: MappingSet): Said => ({
  actor: by,
  about: Option.none(),
  kind: "other",
  text: `changed the screen mapping to ${mapping.name}`,
  ref: Option.none()
})

const reading = <A, I>(schema: Schema.Codec<A, I>, said: (value: A) => Said) => {
  const decode = Schema.decodeUnknownOption(Schema.toCodecJson(schema))
  return (data: unknown): Option.Option<Said> => Option.map(decode(data), said)
}

const decodeFlowOption = Schema.decodeUnknownOption(Schema.toCodecJson(Flow))

const readingFlow = (data: unknown): Option.Option<Said> =>
  Option.flatMap(decodeFlowOption(data), (flow) =>
    flow._tag === "LetterOpened" ? Option.none() : Option.some(saidOfFlow(flow))
  )

const terminalRef = (terminal: TerminalId): Ref => ({ _tag: "TerminalRef", terminal })

const readers: ReadonlyMap<string, (data: unknown) => Option.Option<Said>> = new Map([
  [flowKind, readingFlow],
  [editKind, reading(Edit, (edit) => saidOfEdit(edit))],
  [editMadeKind, reading(EditMade, ({ edit, by }) => saidOfEdit(edit, by))],
  [mappingSetKind, reading(MappingSet, saidOfMapping)],
  [sessionStarted, reading(SessionStarted, ({ agent }) => byNode(agent, "session", "started a Claude session"))],
  [letterBegun, reading(LetterBegun, ({ agent }) => byNode(agent, "session", "began work on a letter"))],
  [
    terminalStarted,
    reading(TerminalFact, ({ terminal, owner, title }) =>
      byNode(owner, "terminal", `opened a terminal: ${title}`, Option.some(terminalRef(terminal)))
    )
  ],
  [
    terminalStopped,
    reading(TerminalFact, ({ terminal, owner, title }) =>
      byNode(owner, "terminal", `closed a terminal: ${title}`, Option.some(terminalRef(terminal)))
    )
  ],
  [
    terminalStartFailed,
    reading(TerminalStartFailure, ({ terminal, owner, title, reason }) =>
      byNode(owner, "error", `could not open a terminal: ${title} (${reason})`, Option.some(terminalRef(terminal)))
    )
  ]
])

const ByAgent = Schema.Struct({ agent: NodeName })

const decodeByAgent = Schema.decodeUnknownOption(Schema.toCodecJson(ByAgent))

const bySystem = (entry: NewFact): Said => ({
  actor: { _tag: "System", name: entry.kind.split(".")[0] ?? entry.kind },
  about: Option.none(),
  kind: "other",
  text: entry.kind,
  ref: Option.none()
})

const plain = (entry: NewFact): Said =>
  Option.match(decodeByAgent(entry.data), {
    onNone: () => bySystem(entry),
    onSome: ({ agent }) => byNode(agent, "other", entry.kind)
  })

const saidOf = (entry: NewFact): Said =>
  Option.getOrElse(
    Option.flatMap(Option.fromNullishOr(readers.get(entry.kind)), (read) => read(entry.data)),
    () => plain(entry)
  )

export const factOf = (definition: Definition, home: NodeName, entry: NewFact): Fact => {
  const said = saidOf(entry)
  const { about, kind, text, ref, event, marked } = said
  const actor = asPerson(peopleIn(definition))(said.actor)
  const slice = sliceOf(
    definition,
    Option.getOrElse(about, () => home)
  )

  return {
    id: entry.id,
    at: entry.at,
    slice,
    actor,
    kind,
    text,
    ref: Option.getOrElse(ref, (): Ref => ({ _tag: "RoomRef", slice })),
    ...(event === undefined ? {} : { event }),
    ...(marked === undefined ? {} : { marked })
  }
}

export const fromLog = Layer.effect(
  LogSource,
  Effect.gen(function* () {
    const log = yield* FactLog

    return LogSource.of({
      past: log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie),
      live: log.appended
    })
  })
)

const encodeFlow = Schema.encodeEffect(Schema.toCodecJson(Flow))

export const fromLogAndGraph = Layer.effect(
  LogSource,
  Effect.gen(function* () {
    const graph = yield* Graph
    const log = yield* FactLog
    const random = yield* SecureRandom.SecureRandom
    const newId = generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))

    const entryOf = Effect.fnUntraced(function* (flow: Flow) {
      const id = yield* newId
      const data = yield* encodeFlow(flow).pipe(Effect.orDie)
      const entry: NewFact = { id, at: flow.at, kind: flowKind, data }

      return entry
    })

    return LogSource.of({
      past: log.after(start, Number.MAX_SAFE_INTEGER).pipe(Effect.orDie),
      live: Stream.merge(log.appended, graph.flow.pipe(Stream.mapEffect(entryOf)))
    })
  })
)

type Kept = { readonly facts: Chunk.Chunk<Fact>; readonly ids: HashSet.HashSet<string> }

type Keeping = readonly [fresh: Chunk.Chunk<Fact>, kept: Kept]

const nothingKept: Kept = { facts: Chunk.empty(), ids: HashSet.empty() }

const keptWith = ([found, now]: Keeping, fact: Fact): Keeping =>
  HashSet.has(now.ids, fact.id)
    ? [found, now]
    : [Chunk.append(found, fact), { facts: Chunk.append(now.facts, fact), ids: HashSet.add(now.ids, fact.id) }]

const keptMore = (kept: Kept, more: ReadonlyArray<Fact>): Keeping =>
  more.reduce<Keeping>(keptWith, [Chunk.empty(), kept])

const oldestFirst = (facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> =>
  facts.toSorted((left, right) => left.at.epochMilliseconds - right.at.epochMilliseconds)

const newestFirst = (facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> => oldestFirst(facts).toReversed()

export const over = <E, R>(base: Layer.Layer<Timeline, E, R>, home: NodeName) =>
  Layer.effect(
    Timeline,
    Effect.gen(function* () {
      const others = yield* Timeline
      const source = yield* LogSource
      const graph = yield* Graph
      const kept = yield* Cell.make(nothingKept)
      const arrived = yield* PubSub.unbounded<Fact>()

      const keep = Effect.fn("LogTimeline.keep")(function* (entries: ReadonlyArray<NewFact>) {
        const definition = yield* graph.definition
        const facts = entries.map((entry) => factOf(definition, home, entry))
        const fresh = yield* Cell.modify(kept, (now) => keptMore(now, facts))
        yield* PubSub.publishAll(arrived, fresh)
      })

      yield* source.live.pipe(
        Stream.runForEach((entry) => keep([entry])),
        Effect.forkScoped({ startImmediately: true })
      )
      yield* Effect.flatMap(source.past, keep)

      const logFacts = (filter: FactFilter) =>
        Effect.map(Cell.get(kept), (now) => Chunk.toReadonlyArray(now.facts).filter(matches(filter)))

      const logFactsLive = (filter: FactFilter) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(arrived)
            const snapshot = yield* Cell.get(kept)

            return Stream.concat(
              Stream.fromIterable(oldestFirst(Chunk.toReadonlyArray(snapshot.facts))),
              Stream.fromSubscription(subscription).pipe(Stream.filter((fact) => !HashSet.has(snapshot.ids, fact.id)))
            ).pipe(Stream.filter(matches(filter)))
          })
        )

      return Timeline.of({
        facts: (filter) =>
          Effect.map(Effect.all([others.facts(filter), logFacts(filter)]), ([theirs, ours]) =>
            newestFirst([...theirs.toReversed(), ...ours])
          ),
        factsLive: (filter) => Stream.merge(others.factsLive(filter), logFactsLive(filter))
      })
    })
  ).pipe(Layer.provide(base))

export const nothingElse = Layer.succeed(
  Timeline,
  Timeline.of({ facts: () => Effect.succeed([]), factsLive: () => Stream.empty })
)
