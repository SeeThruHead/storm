import type { Actor } from "@storm/kernel/Actor.ts"
import { EventId, generateId } from "@storm/kernel/Ids.ts"
import type { MarkId } from "@storm/kernel/Ids.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import type { Mark } from "@storm/kernel/Mark.ts"
import { DateTime, Effect } from "effect"
import type { Definition, NodeKind } from "./Definition.ts"
import { EventKind, EventRefused, MarkRefused, decisionKind } from "./Events.ts"
import type { EventSpec, KindEntry, NewEvent } from "./Events.ts"
import type { EventMarked, EventRecorded } from "./Flow.ts"

export const builtIn: Readonly<Partial<Record<NodeKind, ReadonlyArray<KindEntry>>>> = {
  Agent: [
    {
      kind: decisionKind,
      label: "Decision",
      description: "A design or technical choice an agent made: what, why, and what else it considered.",
      marks: []
    }
  ]
}

const kindsPresent = (definition: Definition): ReadonlyArray<NodeKind> => [
  ...new Set(Object.values(definition.nodes).map((node) => node._tag))
]

const declared = (definition: Definition): ReadonlyArray<KindEntry> =>
  Object.entries(definition.events ?? {}).map(([kind, spec]) => ({
    kind: EventKind.make(kind),
    label: spec.label,
    description: spec.description,
    marks: spec.marks ?? []
  }))

const firstOfEach = (entries: ReadonlyArray<KindEntry>): ReadonlyArray<KindEntry> =>
  entries.filter((entry, index) => entries.findIndex((other) => other.kind === entry.kind) === index)

export const taxonomyOf = (definition: Definition): ReadonlyArray<KindEntry> =>
  firstOfEach([...declared(definition), ...kindsPresent(definition).flatMap((kind) => builtIn[kind] ?? [])])

const builtInFor = (kind: NodeKind, event: EventKind): boolean =>
  (builtIn[kind] ?? []).some((entry) => entry.kind === event)

const declaredFor = (spec: EventSpec | undefined, name: NodeName, kind: NodeKind): boolean =>
  spec !== undefined && (spec.emittedBy.includes(name) || spec.emittedBy.includes(kind))

export const mayEmit = (definition: Definition, name: NodeName, event: EventKind): boolean => {
  const node = definition.nodes[name]
  if (node === undefined) return false

  return builtInFor(node._tag, event) || declaredFor(definition.events?.[event], name, node._tag)
}

const notDeclared = (name: NodeName, event: EventKind) =>
  new EventRefused({
    node: name,
    kind: event,
    message: `${name} has no "${event}" event in the graph's taxonomy, so it can't record one.`
  })

export const recordedEvent = Effect.fn("Taxonomy.recordedEvent")(function* (
  definition: Definition,
  name: NodeName,
  event: NewEvent
) {
  if (!mayEmit(definition, name, event.kind)) return yield* notDeclared(name, event.kind)
  const id = yield* generateId(EventId)
  const at = yield* DateTime.now
  const recorded: EventRecorded = { _tag: "EventRecorded", at, id, node: name, ...event }

  return recorded
})

export const marksOf = (definition: Definition, kind: EventKind): ReadonlyArray<Mark> =>
  taxonomyOf(definition).find((entry) => entry.kind === kind)?.marks ?? []

const undeclaredMark = (event: EventId, kind: EventKind, mark: Mark) =>
  new MarkRefused({
    event,
    kind,
    mark,
    message: `A "${kind}" event has no "${mark}" mark in the graph's taxonomy.`
  })

export type MarkRequest = {
  readonly event: EventId
  readonly kind: EventKind
  readonly mark: Mark
  readonly note?: string | undefined
  readonly id?: MarkId | undefined
}

export const markedEvent = Effect.fn("Taxonomy.markedEvent")(function* (
  definition: Definition,
  { event, kind, mark, note, id }: MarkRequest,
  by: Actor
) {
  if (!marksOf(definition, kind).includes(mark)) return yield* undeclaredMark(event, kind, mark)
  const at = yield* DateTime.now
  const marked: EventMarked = {
    _tag: "EventMarked",
    at,
    event,
    kind,
    mark,
    by,
    ...(note === undefined ? {} : { note }),
    ...(id === undefined ? {} : { id })
  }

  return marked
})
