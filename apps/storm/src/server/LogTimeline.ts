import type { Definition } from "@storm/graph/Definition.ts"
import { Edit } from "@storm/graph/Edit.ts"
import { Flow, flowKind } from "@storm/graph/Flow.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { EditMade, MappingSet, editKind, editMadeKind, mappingSetKind } from "@storm/graph/GraphFacts.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { MessageId, TerminalId } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import type { Ref } from "@storm/kernel/Ref.ts"
import { FactKind, Seq, start } from "@storm/primitives/Fact.ts"
import type { NewFact, StoredFact } from "@storm/primitives/Fact.ts"
import { FactLog, pageSize } from "@storm/primitives/FactLog.ts"
import * as Projection from "@storm/primitives/Projection.ts"
import { LetterBegun, SessionStarted, letterBegun, sessionStarted } from "@storm/sessions/agent/FactLedger.ts"
import { TimelineCursor } from "@storm/timeline/Actions.ts"
import type { Page } from "@storm/timeline/Actions.ts"
import * as Counts from "@storm/timeline/Counts.ts"
import { EventKindName, Fact, FactSeq, matches } from "@storm/timeline/Fact.ts"
import type { EventDetail, FactFilter, MarkDetail, ShownKind } from "@storm/timeline/Fact.ts"
import { countOf, unmarked } from "@storm/timeline/Paging.ts"
import { Timeline } from "@storm/timeline/Timeline.ts"
import { Effect, HashMap, Layer, Option, PubSub, Ref as Cell, Schema, Stream } from "effect"
import { asPerson, peopleIn } from "./People.ts"
import {
  TerminalFact,
  TerminalStartFailure,
  terminalStartFailed,
  terminalStarted,
  terminalStopped
} from "./TerminalFacts.ts"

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

const lapsedWhy = (flow: Extract<Flow, { _tag: "ItemReleased" }>): string =>
  flow.lapsed === undefined ? "" : ", whose lease ran out with no progress"

const releasedText = (flow: Extract<Flow, { _tag: "ItemReleased" }>): string =>
  `put ${flow.item} back in ${flow.queue}${forced(flow)}${lapsedWhy(flow)}`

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
    case "ItemRenewed":
      return byNode(flow.holder, "lease", `kept ${flow.item} from ${flow.queue}, still working on it`)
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
          ...(flow.note === undefined ? {} : { note: flow.note }),
          ...(flow.id === undefined ? {} : { id: flow.id })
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

const readFact = (definition: Definition, home: NodeName, entry: NewFact): Fact => {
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

export const seededKind = FactKind.make("timeline.seeded")

const decodeSeeded = Schema.decodeUnknownOption(Schema.toCodecJson(Fact))

const seededOf = (entry: NewFact): Option.Option<Fact> =>
  entry.kind === seededKind ? decodeSeeded(entry.data) : Option.none()

export const factOf = (definition: Definition, home: NodeName, entry: NewFact): Fact =>
  Option.getOrElse(seededOf(entry), () => readFact(definition, home, entry))

const actorName = (actor: Actor): string => {
  if (actor._tag === "Node") return actor.node
  if (actor._tag === "Person") return actor.handle

  return actor.name
}

const countOfEntry =
  (home: NodeName) =>
  (entry: NewFact): Counts.Counts =>
    Option.match(seededOf(entry), {
      onSome: countOf,
      onNone: () => {
        const said = saidOf(entry)
        const place = Option.getOrElse(said.about, () => home)
        return Counts.one(
          entry.at.epochMilliseconds,
          Counts.countKey(said.marked?.kind ?? said.kind, actorName(said.actor), place)
        )
      }
    })

const Counted = Schema.Struct({ counts: Counts.Counts, upTo: Seq })
type Counted = typeof Counted.Type

export const countsProjection = (home: NodeName) =>
  Projection.make({
    name: Projection.ProjectionName.make("timeline-counts-to"),
    state: Schema.toCodecJson(Counted),
    initial: { counts: Counts.empty, upTo: start },
    step: (counted: Counted, entry: StoredFact): Counted => ({
      counts: Counts.combine(counted.counts, countOfEntry(home)(entry)),
      upTo: entry.seq
    })
  })

const Marked = Schema.Struct({ seq: Seq, mark: Schema.String })
type Marked = typeof Marked.Type

const MarkIndex = Schema.HashMap(Schema.String, Marked)
type MarkIndex = typeof MarkIndex.Type

const markedIn = (index: MarkIndex, entry: StoredFact, said: Pick<Fact, "event" | "marked">): MarkIndex => {
  if (said.event !== undefined) return HashMap.set(index, said.event.id, { seq: entry.seq, mark: unmarked })
  if (said.marked === undefined) return index
  const { event, mark } = said.marked
  return HashMap.modify(index, event, (was) => ({ ...was, mark }))
}

export const marksProjection = Projection.make({
  name: Projection.ProjectionName.make("timeline-marks"),
  state: Schema.toCodecJson(MarkIndex),
  initial: HashMap.empty<string, Marked>(),
  step: (index: MarkIndex, entry: StoredFact) =>
    markedIn(
      index,
      entry,
      Option.getOrElse(seededOf(entry), () => saidOf(entry))
    )
})

const cursorOf = (seq: Seq): TimelineCursor => TimelineCursor.make(seq)

const seqOf = (before: Option.Option<TimelineCursor>): Seq =>
  Seq.make(Option.getOrElse(before, () => Number.MAX_SAFE_INTEGER))

const newestFirst = (facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> =>
  facts.toSorted((left, right) => right.at.epochMilliseconds - left.at.epochMilliseconds)

const olderThan = (entries: ReadonlyArray<{ readonly seq: Seq }>, full: boolean): Option.Option<TimelineCursor> =>
  full ? Option.map(Option.fromNullishOr(entries.at(-1)), (last) => cursorOf(last.seq)) : Option.none()

const withOlder = (facts: ReadonlyArray<Fact>, older: Option.Option<TimelineCursor>): Page =>
  Option.match(older, { onNone: () => ({ facts }), onSome: (cursor) => ({ facts, older: cursor }) })

const withMarkFrom =
  (index: MarkIndex) =>
  (fact: Fact): Fact =>
    fact.event === undefined
      ? fact
      : {
          ...fact,
          mark: Mark.make(
            Option.match(HashMap.get(index, fact.event.id), { onNone: () => unmarked, onSome: (marked) => marked.mark })
          )
        }

const chosenIn = (index: MarkIndex, marks: ReadonlyArray<string>, before: Seq): ReadonlyArray<Marked> =>
  Array.from(HashMap.values(index))
    .filter((entry) => entry.seq < before && marks.includes(entry.mark))
    .toSorted((left, right) => right.seq - left.seq)

export const layer = (home: NodeName) =>
  Layer.effect(
    Timeline,
    Effect.gen(function* () {
      const log = yield* FactLog
      const graph = yield* Graph
      const arrivals = yield* PubSub.unbounded<StoredFact>()
      yield* log.appended.pipe(
        Stream.runForEach((arrival) => PubSub.publish(arrivals, arrival)),
        Effect.forkScoped({ startImmediately: true })
      )

      const caughtUp = Effect.all([log.state(countsProjection(home)), log.state(marksProjection)]).pipe(
        Effect.catchCause((cause) => Effect.logWarning("The Timeline could not bring its counts up to date", cause))
      )
      yield* log.appended.pipe(
        Stream.debounce("500 millis"),
        Stream.runForEach(() => caughtUp),
        Effect.forkScoped({ startImmediately: true })
      )

      const shown = Effect.fnUntraced(function* (entries: ReadonlyArray<StoredFact>, filter: FactFilter) {
        const definition = yield* graph.definition

        return entries
          .map((entry): Fact => ({ ...factOf(definition, home, entry), seq: FactSeq.make(entry.seq) }))
          .filter(matches(filter))
      })

      const shownLive = (entries: Stream.Stream<StoredFact>, filter: FactFilter) =>
        entries.pipe(
          Stream.mapEffect((entry) => shown([entry], filter)),
          Stream.flattenIterable
        )

      const shownPages = (pages: Stream.Stream<ReadonlyArray<StoredFact>>, filter: FactFilter) =>
        pages.pipe(
          Stream.mapEffect((page) => shown(page, filter)),
          Stream.flattenIterable
        )

      const everything = log.pages(start, pageSize).pipe(Stream.orDie)

      const facts = Effect.fn("LogTimeline.facts")(function* (filter: FactFilter) {
        const all = yield* shownPages(everything, filter).pipe(Stream.runCollect)

        return newestFirst(Array.from(all))
      })

      const factsFrom = (filter: FactFilter, from: Seq) =>
        Stream.unwrap(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(arrivals)
            const reached = yield* Cell.make(from)
            const past = log.pages(from, pageSize).pipe(
              Stream.orDie,
              Stream.tap((page) => Cell.update(reached, (seq) => page.at(-1)?.seq ?? seq))
            )
            const fresh = Stream.fromSubscription(subscription).pipe(
              Stream.filterEffect((entry) => Effect.map(Cell.get(reached), (seq) => entry.seq > seq))
            )

            return Stream.concat(shownPages(past, filter), shownLive(fresh, filter))
          })
        )

      const logPage = Effect.fnUntraced(function* (filter: FactFilter, before: Option.Option<TimelineCursor>) {
        const entries = yield* log.before(seqOf(before), pageSize).pipe(Effect.orDie)
        const found = yield* shown(entries, filter)

        return { found, older: olderThan(entries, entries.length === pageSize) }
      })

      const markedPage = Effect.fnUntraced(function* (
        index: MarkIndex,
        filter: FactFilter,
        marks: ReadonlyArray<string>,
        before: Option.Option<TimelineCursor>
      ) {
        const chosen = chosenIn(index, marks, seqOf(before))
        const taken = chosen.slice(0, pageSize)
        const entries = yield* log.at(taken.map((entry) => entry.seq)).pipe(Effect.orDie)
        const found = yield* shown(entries, filter)

        return { found, older: olderThan(taken, chosen.length > pageSize) }
      })

      const countsNow = Effect.fnUntraced(function* () {
        const { counts, upTo } = yield* log.state(countsProjection(home)).pipe(Effect.orDie)
        const definition = yield* graph.definition
        const bySlice = Counts.rekeyed(counts, (key) => {
          const { kind, actor, place } = Counts.partsOf(key)
          return Counts.countKey(kind, actor, sliceOf(definition, NodeName.make(place)))
        })

        return { counts: bySlice, countedTo: FactSeq.make(upTo) }
      })

      const pageFrom = Effect.fnUntraced(function* (filter: FactFilter, before: Option.Option<TimelineCursor>) {
        const index = yield* log.state(marksProjection).pipe(Effect.orDie)
        const { found, older } = yield* filter.marks === undefined
          ? logPage(filter, before)
          : markedPage(index, filter, filter.marks, before)

        return withOlder(found.map(withMarkFrom(index)), older)
      })

      const page = Effect.fn("LogTimeline.page")(function* (filter: FactFilter, before: Option.Option<TimelineCursor>) {
        if (Option.isSome(before)) return yield* pageFrom(filter, before)
        const counted = yield* countsNow()
        const first = yield* pageFrom(filter, Option.some(cursorOf(Seq.make(counted.countedTo + 1))))

        return { ...first, ...counted }
      })

      return Timeline.of({
        facts,
        factsLive: (filter) => factsFrom(filter, start),
        factsAfter: (filter, after) => factsFrom(filter, Seq.make(after)),
        factsFromNow: (filter) => shownLive(Stream.fromPubSub(arrivals), filter),
        page
      })
    })
  )
