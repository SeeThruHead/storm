import { Graph } from "@storm/graph/Graph.ts"
import { Inbox } from "@storm/inbox/Inbox.ts"
import { InboxItemNotFound } from "@storm/inbox/Item.ts"
import type { Item } from "@storm/inbox/Item.ts"
import { FactId, generateId } from "@storm/kernel/Ids.ts"
import type { InboxItemId } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import type { FactKind, NewFact } from "@storm/primitives/Fact.ts"
import { FactLog, pageSize } from "@storm/primitives/FactLog.ts"
import { DateTime, Effect, HashMap, Layer, Option, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import {
  Marked,
  Snoozed,
  inboxDone,
  inboxRead,
  inboxReopened,
  inboxSnoozed,
  listed,
  noItems,
  seenIn,
  step
} from "./InboxFold.ts"

const encodeMarked = Schema.encodeEffect(Schema.toCodecJson(Marked))
const encodeSnoozed = Schema.encodeEffect(Schema.toCodecJson(Snoozed))

const notFound = (item: InboxItemId) => new InboxItemNotFound({ item, message: `There is no inbox item ${item}.` })

export const layer = Layer.effect(
  Inbox,
  Effect.gen(function* () {
    const log = yield* FactLog
    const graph = yield* Graph
    const random = yield* SecureRandom.SecureRandom
    const newId = generateId(FactId).pipe(Effect.provideService(SecureRandom.SecureRandom, random))
    const items = yield* SubscriptionRef.make(noItems)

    const keep = Effect.fn("LogInbox.keep")(function* (facts: ReadonlyArray<NewFact>) {
      const definition = yield* graph.definition
      const seen = seenIn(definition)

      if (Option.isNone(seen)) return
      yield* SubscriptionRef.update(items, (all) => facts.reduce(step(seen.value), all))
    })

    yield* log.appended.pipe(
      Stream.runForEach((fact) => keep([fact])),
      Effect.forkScoped({ startImmediately: true })
    )
    yield* log.pages(start, pageSize).pipe(Stream.runForEach(keep), Effect.orDie)

    const found = Effect.fn("LogInbox.found")(function* (item: InboxItemId) {
      const all = yield* SubscriptionRef.get(items)

      return yield* Effect.fromOption(HashMap.get(all, item)).pipe(Effect.mapError(() => notFound(item)))
    })

    const recorded = Effect.fn("LogInbox.recorded")(function* (
      item: InboxItemId,
      kind: FactKind,
      data: Effect.Effect<Schema.Json, Schema.SchemaError>
    ) {
      const before = yield* found(item)
      const fact: NewFact = { id: yield* newId, at: yield* DateTime.now, kind, data: yield* Effect.orDie(data) }
      yield* log.append([fact]).pipe(Effect.orDie)
      yield* keep([fact])
      const after = yield* Effect.map(SubscriptionRef.get(items), (all) => HashMap.get(all, item))

      return Option.getOrElse(after, (): Item => before)
    })

    return Inbox.of({
      items: Effect.map(SubscriptionRef.get(items), listed),
      itemsLive: SubscriptionRef.changes(items).pipe(Stream.map(listed)),
      markRead: (item) => recorded(item, inboxRead, encodeMarked({ item })),
      markDone: (item) => recorded(item, inboxDone, encodeMarked({ item })),
      snooze: (item, until) => recorded(item, inboxSnoozed, encodeSnoozed({ item, until })),
      reopen: (item) => recorded(item, inboxReopened, encodeMarked({ item }))
    })
  })
)
