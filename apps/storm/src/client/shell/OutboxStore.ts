import type { Actor } from "@storm/kernel/Actor.ts"
import type { ActionKey } from "@storm/kernel/Ids.ts"
import { Context, Effect, Layer, Option, Schema, Stream } from "effect"
import { Saved, actorKey } from "./Outbox.ts"
import type { Outbox, Pending } from "./Outbox.ts"

export class OutboxStore extends Context.Service<
  OutboxStore,
  {
    readonly load: (actor: Actor) => Effect.Effect<Outbox>
    readonly save: (item: Pending) => Effect.Effect<void>
    readonly remove: (actor: Actor, key: ActionKey) => Effect.Effect<void>
    readonly changed: (actor: Actor) => Stream.Stream<void>
  }
>()("storm/client/OutboxStore") {}

const prefix = "storm-outbox/"

const shelfOf = (actor: Actor): string => `${prefix}${actorKey(actor)}/`

const slotOf = (actor: Actor, key: ActionKey): string => `${shelfOf(actor)}${key}`

const decodeSaved = Schema.decodeUnknownOption(Saved)

const encodeSaved = Schema.encodeSync(Saved)

const slotsIn = (storage: Storage): ReadonlyArray<string> =>
  Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? "")

const itemIn = (storage: Storage, slot: string): ReadonlyArray<Pending> =>
  Option.match(decodeSaved(storage.getItem(slot)), { onNone: () => [], onSome: (item) => [item] })

const madeOrder = (left: Pending, right: Pending): number => left.key.localeCompare(right.key)

export const over = (storage: Storage, events: Stream.Stream<StorageEvent>) =>
  OutboxStore.of({
    load: (actor) =>
      Effect.sync(() =>
        slotsIn(storage)
          .filter((slot) => slot.startsWith(shelfOf(actor)))
          .flatMap((slot) => itemIn(storage, slot))
          .filter((item) => actorKey(item.actor) === actorKey(actor))
          .toSorted(madeOrder)
      ),
    save: (item) => Effect.sync(() => storage.setItem(slotOf(item.actor, item.key), encodeSaved(item))),
    remove: (actor, key) => Effect.sync(() => storage.removeItem(slotOf(actor, key))),
    changed: (actor) =>
      events.pipe(
        Stream.filter((event) => event.key === null || event.key.startsWith(shelfOf(actor))),
        Stream.map(() => undefined)
      )
  })

export const layerBrowser = Layer.sync(OutboxStore, () =>
  over(window.localStorage, Stream.fromEventListener<StorageEvent>(window, "storage"))
)
