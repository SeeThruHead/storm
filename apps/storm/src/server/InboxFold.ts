import { TranscriptEntry } from "@storm/sessions/Session.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { Node } from "@storm/graph/Definition.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import { Flow, flowKind } from "@storm/graph/Flow.ts"
import type { MessageDeadLettered, MessageSent } from "@storm/graph/Flow.ts"
import type { Item, ItemKind } from "@storm/inbox/Item.ts"
import { ItemState, newestFirst } from "@storm/inbox/Item.ts"
import { InboxItemId } from "@storm/kernel/Ids.ts"
import type { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { FactKind } from "@storm/primitives/Fact.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { DateTime, HashMap, Option, Schema } from "effect"
import { AskFact, askFactKinds } from "@storm/sessions/agent/Asks.ts"
import type { AskEntry } from "@storm/sessions/agent/Asks.ts"
import { sliceOf } from "./LogTimeline.ts"

export const inboxRead = FactKind.make("inbox.read")
export const inboxDone = FactKind.make("inbox.done")
export const inboxSnoozed = FactKind.make("inbox.snoozed")
export const inboxReopened = FactKind.make("inbox.reopened")

export const Marked = Schema.Struct({ item: InboxItemId })
export const Snoozed = Schema.Struct({ item: InboxItemId, until: Schema.DateTimeUtc })

export type Items = HashMap.HashMap<InboxItemId, Item>

export const noItems: Items = HashMap.empty()

export type Seen = { readonly definition: Definition; readonly owner: NodeName }

const isWindow = Node.isAnyOf(["Window"])

export const seenIn = (definition: Definition): Option.Option<Seen> =>
  Option.map(Option.fromNullishOr(Object.values(definition.nodes).find(isWindow)), (window) => ({
    definition,
    owner: window.owner
  }))

type Raised = { readonly kind: ItemKind; readonly from: NodeName; readonly text: string; readonly ref: Ref }

const isWindowOf = (seen: Seen, name: NodeName): boolean => {
  const node = seen.definition.nodes[name]

  return node !== undefined && Node.isAnyOf(["Window"])(node) && node.owner === seen.owner
}

const mentions = (seen: Seen, text: string): boolean => text.toLowerCase().includes(`@${seen.owner.toLowerCase()}`)

const messageRef = (seen: Seen, id: MessageId | undefined, from: NodeName, to: NodeName): Ref =>
  id === undefined
    ? Ref.cases.RoomRef.make({ slice: sliceOf(seen.definition, from) })
    : Ref.cases.MessageRef.make({ id, from, to })

const fromMessage = (seen: Seen, flow: MessageSent): Option.Option<Raised> => {
  const ref = messageRef(seen, flow.id, flow.from, flow.to)

  if (isWindowOf(seen, flow.from)) return Option.none()

  if (isWindowOf(seen, flow.to)) return Option.some({ kind: "result", from: flow.from, text: flow.text, ref })

  if (mentions(seen, flow.text)) return Option.some({ kind: "mention", from: flow.from, text: flow.text, ref })

  return Option.none()
}

const fromDeadLetter = (seen: Seen, flow: MessageDeadLettered): Option.Option<Raised> => {
  const ref = messageRef(seen, flow.id, flow.from, flow.to)

  if (isWindowOf(seen, flow.from)) {
    return Option.some({
      kind: "failed",
      from: flow.to,
      text: `Your message did not reach ${flow.to}: ${flow.text}`,
      ref
    })
  }

  if (isWindowOf(seen, flow.to)) {
    return Option.some({
      kind: "failed",
      from: flow.from,
      text: `A reply from ${flow.from} did not arrive: ${flow.text}`,
      ref
    })
  }

  return Option.none()
}

const raisedBy = (seen: Seen, flow: Flow): Option.Option<Raised> => {
  if (Flow.isAnyOf(["MessageSent"])(flow)) return fromMessage(seen, flow)

  if (Flow.isAnyOf(["MessageDeadLettered"])(flow)) return fromDeadLetter(seen, flow)

  return Option.none()
}

const decodeFlow = Schema.decodeUnknownOption(Schema.toCodecJson(Flow))
const decodeMarked = Schema.decodeUnknownOption(Schema.toCodecJson(Marked))
const decodeSnoozed = Schema.decodeUnknownOption(Schema.toCodecJson(Snoozed))
const itemIdOf = Schema.decodeUnknownOption(InboxItemId)

const itemOf = (seen: Seen, fact: NewFact, raised: Raised, id: InboxItemId): Item => ({
  id,
  kind: raised.kind,
  slice: sliceOf(seen.definition, raised.from),
  from: Actor.cases.Node.make({ node: raised.from }),
  at: fact.at,
  text: raised.text,
  ref: raised.ref,
  read: false,
  state: ItemState.cases.Open.make({})
})

const raised = (seen: Seen, items: Items, fact: NewFact): Items => {
  const item = Option.all({
    raised: Option.flatMap(decodeFlow(fact.data), (flow) => raisedBy(seen, flow)),
    id: itemIdOf(fact.id)
  })

  return Option.match(item, {
    onNone: () => items,
    onSome: ({ raised: found, id }) =>
      HashMap.has(items, id) ? items : HashMap.set(items, id, itemOf(seen, fact, found, id))
  })
}

const changed = (items: Items, id: InboxItemId, change: (item: Item) => Item): Items =>
  HashMap.modify(items, id, change)

const withState =
  (state: ItemState) =>
  (item: Item): Item => ({ ...item, state })

const marked = (items: Items, fact: NewFact, change: (at: DateTime.Utc) => (item: Item) => Item): Items =>
  Option.match(decodeMarked(fact.data), {
    onNone: () => items,
    onSome: ({ item }) => changed(items, item, change(fact.at))
  })

const snoozed = (items: Items, fact: NewFact): Items =>
  Option.match(decodeSnoozed(fact.data), {
    onNone: () => items,
    onSome: ({ item, until }) => changed(items, item, withState(ItemState.cases.Snoozed.make({ until })))
  })

const decodeAsk = Schema.decodeUnknownOption(Schema.toCodecJson(AskFact))

const askKindValues: ReadonlyArray<string> = Object.values(askFactKinds)

const askText = (entry: AskEntry): string => {
  if (TranscriptEntry.isAnyOf(["SecretAsked"])(entry)) return `Asks you for the secret ${entry.name}: ${entry.reason}`

  if (TranscriptEntry.isAnyOf(["Question"])(entry)) return entry.question

  return ""
}

const settledAsk = (entry: AskEntry): Option.Option<string> => {
  if (TranscriptEntry.isAnyOf(["Answered"])(entry)) return Option.some(entry.question)

  if (TranscriptEntry.isAnyOf(["SecretStored"])(entry)) return Option.some(entry.request)

  if (TranscriptEntry.isAnyOf(["AskExpired"])(entry)) return Option.some(entry.ask)

  return Option.none()
}

const askRaised = (seen: Seen, items: Items, fact: NewFact, agent: NodeName, entry: AskEntry): Items =>
  Option.match(itemIdOf(entry.id), {
    onNone: () => items,
    onSome: (id) =>
      HashMap.has(items, id)
        ? items
        : HashMap.set(
            items,
            id,
            itemOf(
              seen,
              fact,
              {
                kind: "ask",
                from: agent,
                text: askText(entry),
                ref: Ref.cases.RoomRef.make({ slice: sliceOf(seen.definition, agent) })
              },
              id
            )
          )
  })

const asked = (seen: Seen, items: Items, fact: NewFact): Items =>
  Option.match(decodeAsk(fact.data), {
    onNone: () => items,
    onSome: ({ agent, entry }) =>
      Option.match(settledAsk(entry), {
        onNone: () => askRaised(seen, items, fact, agent, entry),
        onSome: (ask) =>
          Option.match(itemIdOf(ask), {
            onNone: () => items,
            onSome: (id) => changed(items, id, withState(ItemState.cases.Done.make({ at: fact.at })))
          })
      })
  })

export const step =
  (seen: Seen) =>
  (items: Items, fact: NewFact): Items => {
    if (fact.kind === flowKind) return raised(seen, items, fact)

    if (askKindValues.includes(fact.kind)) return asked(seen, items, fact)

    if (fact.kind === inboxRead) return marked(items, fact, () => (item) => ({ ...item, read: true }))

    if (fact.kind === inboxDone) return marked(items, fact, (at) => withState(ItemState.cases.Done.make({ at })))

    if (fact.kind === inboxSnoozed) return snoozed(items, fact)

    if (fact.kind === inboxReopened) return marked(items, fact, () => withState(ItemState.cases.Open.make({})))

    return items
  }

export const listed = (items: Items): ReadonlyArray<Item> => newestFirst([...HashMap.values(items)])
