import * as Fake from "@storm/framework/Fake.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { DocSlug, InboxItemId, NodeName, PersonHandle, TicketKey, generateId } from "@storm/kernel/Ids.ts"
import type { InboxItemId as InboxItemIdType } from "@storm/kernel/Ids.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { DateTime, Duration, Effect, Layer, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import { Inbox } from "./Inbox.ts"
import { InboxItemNotFound, Item, ItemState, newestFirst } from "./Item.ts"
import type { ItemKind } from "./Item.ts"

type Line = readonly [kind: ItemKind, slice: string, from: Actor, ago: number, text: string, ref: Ref]

const agent = (node: string) => Actor.cases.Node.make({ node: NodeName.make(node) })

const person = (handle: string, name: string, role: string) =>
  Actor.cases.Person.make({ handle: PersonHandle.make(handle), name, role })

const system = (name: string) => Actor.cases.System.make({ name })
const ticket = (key: string) => Ref.cases.TicketRef.make({ key: TicketKey.make(key) })
const room = (slice: string) => Ref.cases.RoomRef.make({ slice: NodeName.make(slice) })
const doc = (slug: string) => Ref.cases.DocRef.make({ doc: DocSlug.make(slug) })

const lines: ReadonlyArray<Line> = [
  [
    "result",
    "storm",
    agent("storm-worker-3"),
    4,
    "The slice sidebar is running on :5173; screenshot in the PM chat.",
    ticket("ST-140")
  ],
  [
    "mention",
    "storm",
    agent("storm-lead"),
    9,
    "@Shane how many retries before a work-queue item dead-letters?",
    ticket("ST-137")
  ],
  ["due", "storm", system("Storm"), 30, "ST-137 Work queue dead letter is due today.", ticket("ST-137")],
  [
    "reply",
    "storm",
    person("lena", "Lena Park", "designer"),
    41,
    "Replied in the room: the hover colour is a touch light in dark mode.",
    room("storm")
  ],
  [
    "assigned",
    "homelab",
    agent("homelab-keeper"),
    55,
    "Assigned you HL-41: restart the Gitea runner with the new token.",
    ticket("HL-41")
  ],
  ["result", "media", agent("media-encoder"), 140, "Ghost in the Shell is in Plex, VMAF 95.4.", ticket("MED-11")],
  [
    "mention",
    "beacon",
    person("priya", "Priya Shah", "finance"),
    70,
    "@Shane can the currency column go next to the amount?",
    room("beacon")
  ],
  [
    "result",
    "atlas",
    agent("wt-checkout-retry"),
    95,
    "PR 4471 is waiting on review; atlas web is up on :3000.",
    ticket("AT-311")
  ],
  [
    "failed",
    "atlas",
    system("Slack bridge"),
    12,
    "Your post in #atlas-checkout did not reach Slack while it reconnects.",
    room("atlas")
  ],
  ["reply", "storm", agent("storm-pm"), 180, "Replied on the primitives PRD: three of six done.", doc("prd-primitives")]
]

export const resultArrives = Duration.seconds(25)

const arriving: Line = [
  "result",
  "storm",
  agent("storm-worker-2"),
  0,
  "PR 213 merged; ST-134 is done.",
  ticket("ST-134")
]

const open = ItemState.cases.Open.make({})

const itemOf = Effect.fnUntraced(function* ([kind, slice, from, ago, text, ref]: Line) {
  const id = yield* generateId(InboxItemId)
  const now = yield* DateTime.now

  return yield* Schema.decodeEffect(Item)({
    id,
    kind,
    slice,
    from,
    at: DateTime.subtract(now, { minutes: ago }),
    text,
    ref,
    read: false,
    state: open
  }).pipe(Effect.orDie)
})

export const layer = Layer.effect(
  Inbox,
  Effect.gen(function* () {
    const first = yield* Effect.forEach(lines, itemOf)
    const items = yield* SubscriptionRef.make<ReadonlyArray<Item>>(first)
    const random = yield* SecureRandom.SecureRandom

    yield* Fake.play([
      Fake.step(
        resultArrives,
        Effect.flatMap(Effect.provideService(itemOf(arriving), SecureRandom.SecureRandom, random), (item) =>
          SubscriptionRef.update(items, (all) => [...all, item])
        )
      )
    ])

    const change = Effect.fnUntraced(function* (id: InboxItemIdType, edit: (item: Item, now: DateTime.Utc) => Item) {
      const now = yield* DateTime.now

      const changed = yield* SubscriptionRef.modify(items, (all): readonly [Item | undefined, ReadonlyArray<Item>] => {
        const found = all.find((item) => item.id === id)
        const next = found === undefined ? undefined : edit(found, now)

        return [next, all.map((item) => (item.id === id && next !== undefined ? next : item))]
      })

      return yield* Effect.mapError(
        Effect.fromNullishOr(changed),
        () => new InboxItemNotFound({ item: id, message: `There is no inbox item ${id}.` })
      )
    })

    return Inbox.of({
      items: Effect.map(SubscriptionRef.get(items), newestFirst),
      itemsLive: SubscriptionRef.changes(items).pipe(Stream.map(newestFirst)),
      markRead: Effect.fn("Inbox.markRead")(function* (id: InboxItemIdType) {
        return yield* change(id, (item) => ({ ...item, read: true }))
      }),
      markDone: Effect.fn("Inbox.markDone")(function* (id: InboxItemIdType) {
        return yield* change(id, (item, now) => ({
          ...item,
          read: true,
          state: ItemState.cases.Done.make({ at: now })
        }))
      }),
      snooze: Effect.fn("Inbox.snooze")(function* (id: InboxItemIdType, until: DateTime.Utc) {
        return yield* change(id, (item) => ({ ...item, state: ItemState.cases.Snoozed.make({ until }) }))
      }),
      reopen: Effect.fn("Inbox.reopen")(function* (id: InboxItemIdType) {
        return yield* change(id, (item) => ({ ...item, state: open }))
      })
    })
  })
)
