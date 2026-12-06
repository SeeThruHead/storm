import { describe, expect, it } from "@effect/vitest"
import { Effect, Layer, Option, PubSub, Ref, Schedule, Schema, Stream } from "effect"
import { KeyValueStore } from "effect/persistence"
import { Tabs, UiState, View } from "spar"
import * as Testing from "spar/testing"
import * as State from "../src/State.ts"
import * as Timeline from "../src/render/Timeline.ts"
import { Tree, UiTree } from "../src/internal/uiTree.ts"

const keeping = Layer.sync(UiTree, () => {
  const tree = new Tree()

  tree.keepAtLeast(10)

  return tree
})

const sharedTabs = Effect.map(PubSub.unbounded<string>(), (told): Tabs.Tabs => ({
  exclusively: (_name, effect) => effect,
  stay: () => Effect.void,
  here: () => Effect.succeed(true),
  announce: (name) => Effect.asVoid(PubSub.publish(told, name)),
  announced: (name) =>
    Stream.fromPubSub(told).pipe(
      Stream.filter((heard) => heard === name),
      Stream.map(() => undefined),
    ),
}))

const Inner = Effect.fn("Inner")(
  function* () {
    const open = yield* UiState.make("open", Schema.Boolean, false)

    yield* UiState.set(open, true)

    return { open: UiState.value(open) }
  },
  Effect.map(View.of(({ open }) => <output aria-label="Open">{String(open)}</output>)),
)

const Outer = Effect.fn("Outer")(
  function* () {
    return { inner: yield* View.mount(Inner, {}) }
  },
  Effect.map(View.of(({ inner }) => <main>{inner}</main>)),
)

describe("what a write leaves behind", () => {
  it.effect("an entry outside any span carries empty ids and no payload", () =>
    Effect.gen(function* () {
      const state = yield* State.current
      const size = yield* state.slot(["Shell", "Sidebar"], Schema.Int, 1)

      yield* size.set("grown", 2)

      const [written] = yield* state.log.get

      expect([written?.slot, written?.traceId, written?.spanId]).toEqual([
        "Shell / Sidebar",
        "",
        "",
      ])
      expect(written !== undefined && "payload" in written).toBe(false)
    }).pipe(Effect.scoped, Effect.provide(keeping)),
  )

  it.effect("a slot picks a part that follows it", () =>
    Effect.gen(function* () {
      const state = yield* State.current
      const size = yield* state.slot(["size"], Schema.Int, 1)
      const doubled = size.pick((now) => now * 2)

      yield* size.set("grown", 3)

      expect(yield* doubled.get).toBe(6)
    }).pipe(Effect.scoped, Effect.provide(keeping)),
  )

  it.effect("a saved slot with no name of its own is kept under its path", () =>
    Effect.gen(function* () {
      const state = yield* State.current
      const size = yield* state.slot(["Shell", "Sidebar"], Schema.Int, 1)

      yield* size.set("grown", 4)

      const store = yield* KeyValueStore.KeyValueStore

      expect(yield* store.get("spar/state/Shell / Sidebar")).toBe("4")
    }).pipe(
      Effect.scoped,
      Effect.provide(
        Layer.mergeAll(keeping, State.saved).pipe(Layer.provideMerge(KeyValueStore.layerMemory)),
      ),
    ),
  )

  it.live("a value another tab saved is written as coming from another tab", () =>
    Effect.gen(function* () {
      const tabs = yield* sharedTabs
      const storage = yield* Layer.build(KeyValueStore.layerMemory)
      const tab = Layer.mergeAll(keeping, State.saved).pipe(
        Layer.provide(Layer.succeedContext(storage)),
        Layer.provideMerge(Layer.succeed(Tabs.Tabs, tabs)),
      )
      const here = yield* Layer.build(tab)
      const there = yield* Layer.build(tab)
      const slotIn = Effect.flatMap(State.current, (state) =>
        state.slot(["size"], Schema.Int, 1, "size"),
      )
      const mine = yield* Effect.provideContext(slotIn, here)
      const theirs = yield* Effect.provideContext(slotIn, there)

      yield* theirs.set("grown", 7)

      const names = yield* Effect.flatMap(State.current, (state) => state.log.get).pipe(
        Effect.map((log) => log.map((entry) => entry.name)),
        Effect.provideContext(here),
        Effect.repeat({
          until: (now) => now.includes("another tab"),
          schedule: Schedule.spaced("5 millis"),
        }),
        Effect.timeout("1 second"),
      )

      expect([names, yield* mine.value.get]).toEqual([["another tab"], 7])
    }).pipe(Effect.scoped),
  )

  it.live("a UI state write is noted under its component's path", () =>
    Effect.gen(function* () {
      const noted = yield* Ref.make<ReadonlyArray<string>>([])
      const recorder = (moment: Timeline.Noted) =>
        Ref.update(noted, (now) => [...now, `${moment.kind} ${moment.name}`])

      yield* Testing.mount(Outer).pipe(
        Effect.provideService(Timeline.Recorder, Option.some(recorder)),
      )
      yield* Testing.eventually(() =>
        expect(Ref.getUnsafe(noted)).toContain("ui Outer / Inner . open"),
      )
    }).pipe(Effect.provide(State.layer)),
  )
})
