import type { Actor } from "@storm/kernel/Actor.ts"
import { EventId, generateId } from "@storm/kernel/Ids.ts"
import type { MarkId } from "@storm/kernel/Ids.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import type { Mark } from "@storm/kernel/Mark.ts"
import { StoredKind } from "@storm/kernel/ShownKinds.ts"
import { Array as Arr, DateTime, Effect, Option, Schema } from "effect"
import type { Definition, NodeKind } from "./Definition.ts"
import { EventRefused, KindName, MarkRefused, storedCategories } from "./Events.ts"
import type { EventKind, EventSpec, IconName, KindEntry, NewEvent } from "./Events.ts"
import type { EventMarked, EventRecorded } from "./Flow.ts"

export const builtIn: Readonly<Partial<Record<NodeKind, ReadonlyArray<KindEntry>>>> = {
  Agent: [
    {
      kind: KindName.make("decision"),
      label: "Decision",
      description: "A design or technical choice an agent made: what, why, and what else it considered.",
      marks: []
    }
  ]
}

const sameName = (left: string, right: string): boolean => left === right

const kindsPresent = (definition: Definition): ReadonlyArray<NodeKind> => [
  ...new Set(Object.values(definition.nodes).map((node) => node._tag))
]

const coversOf = (covers: ReadonlyArray<StoredKind> | undefined): { readonly covers?: ReadonlyArray<StoredKind> } =>
  covers === undefined ? {} : { covers }

const iconOf = (icon: IconName | undefined): { readonly icon?: IconName } => (icon === undefined ? {} : { icon })

const quietOf = (quiet: boolean | undefined): { readonly quiet?: boolean } => (quiet === undefined ? {} : { quiet })

const declared = (definition: Definition): ReadonlyArray<KindEntry> =>
  Object.entries(definition.events ?? {}).map(([kind, spec]) => ({
    kind: KindName.make(kind),
    label: spec.label,
    description: spec.description,
    marks: spec.marks ?? [],
    ...coversOf(spec.covers),
    ...iconOf(spec.icon),
    ...quietOf(spec.quiet)
  }))

const overriding =
  (own: ReadonlyArray<KindEntry>) =>
  (category: KindEntry): KindEntry =>
    Option.match(
      Arr.findFirst(own, (entry) => sameName(entry.kind, category.kind)),
      {
        onNone: () => category,
        onSome: (entry) => ({
          ...entry,
          ...coversOf(entry.covers ?? category.covers),
          ...iconOf(entry.icon ?? category.icon),
          ...quietOf(entry.quiet ?? category.quiet)
        })
      }
    )

const firstOfEach = (entries: ReadonlyArray<KindEntry>): ReadonlyArray<KindEntry> =>
  entries.filter((entry, index) => entries.findIndex((other) => sameName(other.kind, entry.kind)) === index)

export const taxonomyOf = (definition: Definition): ReadonlyArray<KindEntry> => {
  const own = declared(definition)
  return firstOfEach([
    ...storedCategories.map(overriding(own)),
    ...own,
    ...kindsPresent(definition).flatMap((kind) => builtIn[kind] ?? [])
  ])
}

export class KindsOverlap extends Schema.TaggedError<KindsOverlap, { readonly brand: unique symbol }>()(
  "KindsOverlap",
  { kind: StoredKind, first: KindName, second: KindName, message: Schema.NonEmptyString }
) {}

type Claim = { readonly kind: StoredKind; readonly by: KindName }

const claimsOf = (taxonomy: ReadonlyArray<KindEntry>): ReadonlyArray<Claim> =>
  taxonomy.flatMap((entry) => (entry.covers ?? []).map((kind) => ({ kind, by: entry.kind })))

const claimedBefore =
  (claims: ReadonlyArray<Claim>) =>
  (claim: Claim, index: number): Option.Option<KindsOverlap> =>
    Option.map(
      Arr.findFirst(claims.slice(0, index), (earlier) => earlier.kind === claim.kind),
      (earlier) =>
        new KindsOverlap({
          kind: claim.kind,
          first: earlier.by,
          second: claim.by,
          message: `The graph's taxonomy puts "${claim.kind}" facts under both "${earlier.by}" and "${claim.by}"; give each to one.`
        })
    )

export const overlapOf = (taxonomy: ReadonlyArray<KindEntry>): Option.Option<KindsOverlap> => {
  const claims = claimsOf(taxonomy)
  return Arr.findFirst(claims.map(claimedBefore(claims)), Option.isSome).pipe(Option.flatten)
}

export const checked = Effect.fn("Taxonomy.checked")(function* (definition: Definition) {
  const overlap = overlapOf(taxonomyOf(definition))
  if (Option.isSome(overlap)) return yield* overlap.value

  return definition
})

const builtInFor = (kind: NodeKind, event: EventKind): boolean =>
  (builtIn[kind] ?? []).some((entry) => sameName(entry.kind, event))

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
  taxonomyOf(definition).find((entry) => sameName(entry.kind, kind))?.marks ?? []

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
