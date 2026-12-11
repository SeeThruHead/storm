import { assert, describe, it } from "@effect/vitest"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { ActionKey, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Effect, Schema, Stream } from "effect"
import { Saved } from "./Outbox.ts"
import type { Pending } from "./Outbox.ts"
import { over } from "./OutboxStore.ts"

const shane = NodeActor.make({ node: NodeName.make("shane") })

const agent = NodeActor.make({ node: NodeName.make("storm-pm") })

const key = (n: number) => Schema.decodeSync(ActionKey)(`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`)

const item = (n: number, overrides: Partial<Pending> = {}): Pending => ({
  key: key(n),
  actor: shane,
  action: { _tag: "SetPreferences", payload: { preferences: { theme: "dark" } } },
  made: DateTime.makeUnsafe(0),
  state: { _tag: "Queued" },
  ...overrides
})

const plantedForShane = Schema.encodeSync(Saved)(item(2))

const fresh = () => {
  window.localStorage.clear()

  return over(window.localStorage, Stream.empty)
}

describe("the outbox in the browser's storage", () => {
  it.effect("an item queued as Shane is never loaded for an agent signed in after him", () =>
    Effect.gen(function* () {
      const store = fresh()
      yield* store.save(item(1))

      const forAgent = yield* store.load(agent)
      const forShane = yield* store.load(shane)

      assert.deepStrictEqual(forAgent, [])
      assert.deepStrictEqual(forShane, [item(1)])
    })
  )

  it.effect("an item planted under one actor that names another is loaded for neither", () =>
    Effect.gen(function* () {
      const store = fresh()
      window.localStorage.setItem(`storm-outbox/node:storm-pm/${key(2)}`, plantedForShane)

      const forAgent = yield* store.load(agent)
      const forShane = yield* store.load(shane)

      assert.deepStrictEqual(forAgent, [])
      assert.deepStrictEqual(forShane, [])
    })
  )

  it.effect("items come back in the order they were made, each in the state it was saved in", () =>
    Effect.gen(function* () {
      const store = fresh()
      yield* store.save(item(3))
      yield* store.save(item(1, { state: { _tag: "Sending" } }))

      const loaded = yield* store.load(shane)

      assert.deepStrictEqual(loaded, [item(1, { state: { _tag: "Sending" } }), item(3)])
    })
  )

  it.effect("a settled item is gone, and something unreadable in storage is skipped", () =>
    Effect.gen(function* () {
      const store = fresh()
      yield* store.save(item(1))
      yield* store.save(item(2))
      window.localStorage.setItem(`storm-outbox/node:shane/${key(9)}`, "not json")
      yield* store.remove(shane, key(1))

      const loaded = yield* store.load(shane)

      assert.deepStrictEqual(loaded, [item(2)])
    })
  )
})
