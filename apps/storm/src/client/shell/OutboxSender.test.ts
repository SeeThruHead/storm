import { assert, describe, it } from "@effect/vitest"
import { identifiedAs } from "@storm/framework/Identity.testing.ts"
import { NodeActor } from "@storm/kernel/Actor.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { ActionKey, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Effect, Layer, Option, Result, Schema, Stream } from "effect"
import { AtomRegistry } from "effect/reactivity"
import { RpcTest } from "effect/rpc"
import { actions } from "../../contract.ts"
import * as Api from "../../server/Api.ts"
import * as Fakes from "../../server/Fakes.ts"
import { Live } from "./Live.ts"
import { Saved, mine } from "./Outbox.ts"
import type { Pending } from "./Outbox.ts"
import { OutboxSender, layer as senderLayer } from "./OutboxSender.ts"
import { OutboxStore, over } from "./OutboxStore.ts"
import { StormApi } from "./StormApi.ts"

const agent = NodeActor.make({ node: NodeName.make("storm-pm") })

const shaneKey = Schema.decodeSync(ActionKey)("0190a000-0000-7000-8000-000000000001")

const queuedByShane: Pending = {
  key: shaneKey,
  actor: owner,
  action: { _tag: "SetPreferences", payload: { preferences: { theme: "light" } } },
  made: DateTime.makeUnsafe(0),
  state: { _tag: "Queued" }
}

const shaneSlot = `storm-outbox/person:shane/${shaneKey}`

const savedByShane = Schema.encodeSync(Saved)(queuedByShane)

const apiAs = (actor: Actor) =>
  Layer.effect(
    StormApi,
    Effect.map(RpcTest.makeClient(actions, { flatten: true }), (call) => StormApi.of({ call }))
  ).pipe(Layer.provide([Api.handlers, identifiedAs(actor)]), Layer.provide(Fakes.layer))

const clientAs = (actor: Actor) =>
  senderLayer.pipe(
    Layer.provideMerge(Layer.sync(OutboxStore, () => over(window.localStorage, Stream.empty))),
    Layer.provideMerge(Live.layer),
    Layer.provideMerge(AtomRegistry.layer),
    Layer.provideMerge(apiAs(actor))
  )

const signedIn = Effect.gen(function* () {
  const live = yield* Live

  return yield* live.state.changes.pipe(
    Stream.filterMap((state) => (state.me === null ? Result.failVoid : Result.succeed(state.me))),
    Stream.runHead,
    Effect.flatMap(Effect.fromOption)
  )
})

const sentAllOf = (me: Actor) =>
  Effect.flatMap(Effect.service(Live), (live) =>
    live.state
      .watch((state) => mine(state.outbox, me).length === 0)
      .pipe(
        Stream.filter((sent) => sent),
        Stream.runHead
      )
  )

describe("the outbox sender", () => {
  it.live("a change Shane queued is not sent when the page comes back signed in as an agent", () =>
    Effect.gen(function* () {
      window.localStorage.clear()
      window.localStorage.setItem(shaneSlot, savedByShane)

      yield* Effect.gen(function* () {
        const me = yield* signedIn
        const outbox = yield* OutboxSender
        yield* outbox.queue({ _tag: "SetPreferences", payload: { preferences: { theme: "dark" } } })
        yield* sentAllOf(me)

        assert.deepStrictEqual(me, agent)
      }).pipe(Effect.scoped, Effect.provide(clientAs(agent)))

      assert.strictEqual(window.localStorage.getItem(shaneSlot), savedByShane)
      assert.strictEqual(window.localStorage.length, 1)
    })
  )

  it.live("a change Shane queued before the page went away is sent when he comes back, and leaves storage", () =>
    Effect.gen(function* () {
      window.localStorage.clear()
      const made = yield* DateTime.now
      const fresh = yield* Schema.encodeEffect(Saved)({ ...queuedByShane, made })
      window.localStorage.setItem(shaneSlot, fresh)

      const saved = yield* Effect.gen(function* () {
        const { call } = yield* StormApi

        const light = yield* call("WatchPreferences", {}).pipe(
          Stream.filter((preferences) => preferences.theme === "light"),
          Stream.runHead,
          Effect.timeout("5 seconds")
        )

        yield* sentAllOf(owner)

        return light
      }).pipe(Effect.scoped, Effect.provide(clientAs(owner)))

      assert.isTrue(Option.isSome(saved))
      assert.strictEqual(window.localStorage.length, 0)
    })
  )
})
