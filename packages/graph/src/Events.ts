import { EventId, NodeName } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { StoredKind, isStoredKind } from "@storm/kernel/ShownKinds.ts"
import { Schema } from "effect"

export const KindName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/)).pipe(Schema.brand("KindName"))

export type KindName = typeof KindName.Type

export const IconName = Schema.Literals(["speech", "prompt", "branch", "flask", "question", "alert", "rocket", "page"])

export type IconName = typeof IconName.Type

export const KindEntry = Schema.Struct({
  kind: KindName,
  label: Schema.NonEmptyString,
  description: Schema.String,
  marks: Schema.Array(Mark),
  covers: Schema.optionalKey(Schema.Array(StoredKind)),
  icon: Schema.optionalKey(IconName),
  quiet: Schema.optionalKey(Schema.Boolean)
})

export type KindEntry = typeof KindEntry.Type

const category = (
  kind: string,
  icon: IconName,
  label: string,
  description: string,
  covers: ReadonlyArray<StoredKind>,
  quiet = false
): KindEntry => ({
  kind: KindName.make(kind),
  label,
  description,
  marks: [],
  covers,
  icon,
  ...(quiet ? { quiet } : {})
})

export const storedCategories: ReadonlyArray<KindEntry> = [
  category("message", "speech", "Message", "Messages between people and agents, and the rooms they are sent in.", [
    "message",
    "room"
  ]),
  category("tool", "prompt", "Tool", "Nodes, sessions and terminals starting and stopping, marks, and anything else.", [
    "node",
    "session",
    "terminal",
    "mark",
    "other"
  ]),
  category("code", "branch", "Code", "Pull requests.", ["pr"]),
  category("ci", "flask", "CI", "Checks run on a change.", []),
  category("ask", "question", "Ask", "Questions an agent asked.", []),
  category("error", "alert", "Error", "Something that failed.", ["error"]),
  category("deploy", "rocket", "Deploy", "A release going out.", ["deploy"]),
  category("plan", "page", "Plan", "Tickets, documents and queued work.", ["ticket", "doc", "queue"]),
  category(
    "lease",
    "page",
    "Lease",
    "A holder keeping a queue item it is still working on. Left out unless you show this kind.",
    ["lease"],
    true
  )
]

export const isCategoryName = (name: string): boolean => storedCategories.some((entry) => entry.kind === name)

export const isReservedKind = (name: string): boolean => isStoredKind(name) || isCategoryName(name)

export const EventKind = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/))
  .check(Schema.makeFilter((name: string) => !isReservedKind(name)))
  .pipe(Schema.brand("EventKind"))

export type EventKind = typeof EventKind.Type

export const decisionKind = EventKind.make("decision")

export const EventSpec = Schema.Struct({
  label: Schema.NonEmptyString,
  description: Schema.String,
  emittedBy: Schema.Array(Schema.NonEmptyString),
  marks: Schema.optionalKey(Schema.Array(Mark)),
  covers: Schema.optionalKey(Schema.Array(StoredKind)),
  icon: Schema.optionalKey(IconName),
  quiet: Schema.optionalKey(Schema.Boolean)
})

export type EventSpec = typeof EventSpec.Type

const isEventKind = Schema.is(EventKind)

const isDeclarable = (name: string): boolean => isEventKind(name) || isCategoryName(name)

export const Events = Schema.Record(Schema.String, EventSpec).check(
  Schema.makeFilter((events) => Object.keys(events).every(isDeclarable))
)

export type Events = typeof Events.Type

export const NewEvent = Schema.Struct({
  kind: EventKind,
  text: Schema.NonEmptyString,
  why: Schema.optionalKey(Schema.NonEmptyString),
  alternatives: Schema.optionalKey(Schema.Array(Schema.NonEmptyString))
})

export type NewEvent = typeof NewEvent.Type

export class EventRefused extends Schema.TaggedError<EventRefused, { readonly brand: unique symbol }>()(
  "EventRefused",
  { node: NodeName, kind: EventKind, message: Schema.NonEmptyString }
) {}

export class MarkRefused extends Schema.TaggedError<MarkRefused, { readonly brand: unique symbol }>()("MarkRefused", {
  event: EventId,
  kind: EventKind,
  mark: Mark,
  message: Schema.NonEmptyString
}) {}
