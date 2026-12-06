import { expect, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Schema } from "effect"
import { For, Reactive, compose, withEffectProps, withProps } from "spar"
import * as Testing from "spar/testing"
import { Header } from "../builtins/Header.tsx"
import { builtins } from "../builtins/index.ts"
import * as Client from "./Client.ts"
import { define, noEvents } from "./Component.ts"
import type { Registry } from "./Component.ts"
import { Placement, Screen } from "./Layout.ts"
import { Live } from "./Live.ts"
import { Mount } from "./Mount.tsx"
import { Sdk, Storm } from "./Sdk.ts"
import { Shell } from "./Shell.tsx"
import { layerFake, screensFake } from "./StormApi.testing.ts"

const Note = Schema.Struct({ text: Schema.String })

const Hello = define({
  name: "test/hello",
  options: Note,
  publishes: noEvents,
  view: compose(withProps({ options: Note }))((props) => <main aria-label="Hello">{props.options.text}</main>)
})

const Stack = Schema.Struct({ children: Schema.Array(Placement) })

const Stacked = define({
  name: "test/stack",
  options: Stack,
  publishes: noEvents,
  view: compose(withProps({ options: Stack }))((props) => (
    <div aria-label="Stack" role="group">
      <For each={props.options.children} by={(child) => JSON.stringify(child)}>
        {(child) => <Mount placement={child} />}
      </For>
    </div>
  ))
})

const Counted = Schema.Union([Schema.TaggedStruct("Counted", { count: Schema.Int })])

const counterEvents = { name: "test/counter", publishes: Counted }

const Counter = define({
  ...counterEvents,
  options: Schema.Struct({}),
  view: compose(
    withProps({ options: Schema.Struct({}) }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        return { onCount: sdk.events.publish(counterEvents, { _tag: "Counted", count: 3 }).pipe(Effect.orDie) }
      })
    )
  )((props) => (
    <button type="button" onClick={props.onCount}>
      Count
    </button>
  ))
})

const Listener = define({
  name: "test/listener",
  options: Schema.Struct({}),
  publishes: noEvents,
  view: compose(
    withProps({ options: Schema.Struct({}) }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        const latest = yield* sdk.events.latest(counterEvents, "Counted")
        return {
          heard: Reactive.map(latest, (event) =>
            Option.match(event, { onNone: () => "nothing yet", onSome: (counted) => `heard ${counted.count}` })
          )
        }
      })
    )
  )((props) => <output aria-label="Heard">{props.heard}</output>)
})

const registry: Registry = [
  ...builtins,
  ...[Hello, Stacked, Counter, Listener].map((component) => component.registered)
]

const screenOf = (root: unknown) => Schema.decodeUnknownSync(Screen)({ name: "Test", root })

const showing = Effect.fnUntraced(function* (root: unknown) {
  const live = yield* Live
  const screen = screenOf(root)
  yield* live.commands.screensLoaded([screen])
  yield* live.commands.screenUsed(screen.name)
  yield* Testing.mount(Shell)
})

const app = Client.layer(registry, layerFake, screensFake)

it.live("a screen whose root is one component shows only that component, filling the screen", () =>
  Effect.gen(function* () {
    yield* showing({ component: "test/hello", options: { text: "Just me" } })
    const hello = yield* Testing.find("main", "Hello")
    expect(hello.textContent).toBe("Just me")
    expect(document.querySelector(".column")).toBeNull()
  }).pipe(Effect.scoped, Effect.provide(app))
)

it.live("a component can hold other components, each placed through the same registry", () =>
  Effect.gen(function* () {
    yield* showing({
      component: "test/stack",
      options: {
        children: [{ component: "test/hello", options: { text: "First" } }, { component: "storm/header" }]
      }
    })
    const stack = yield* Testing.find("group", "Stack")
    yield* Testing.eventually(() => expect(stack.querySelector("main")?.textContent).toBe("First"))
    yield* Testing.eventually(() => expect(stack.querySelector(".head h1")?.textContent).toBe("Storm"))
  }).pipe(Effect.scoped, Effect.provide(app))
)

it.live("one component publishes a custom event and another reacts to it", () =>
  Effect.gen(function* () {
    yield* showing({
      component: "test/stack",
      options: { children: [{ component: "test/counter" }, { component: "test/listener" }] }
    })
    const heard = yield* Testing.find("status", "Heard")
    expect(heard.textContent).toBe("nothing yet")
    yield* Testing.click("button", "Count")
    yield* Testing.eventually(() => expect(heard.textContent).toBe("heard 3"))
  }).pipe(Effect.scoped, Effect.provide(app))
)

it.live("bad options or an unknown component show a broken slot instead of failing the screen", () =>
  Effect.gen(function* () {
    yield* showing({
      component: "test/stack",
      options: { children: [{ component: "test/hello", options: { text: 4 } }, { component: "mod/missing" }] }
    })
    yield* Testing.eventually(() => expect(document.querySelectorAll('[role="alert"]')).toHaveLength(2))
    yield* Testing.findText("No component is registered by this name.")
  }).pipe(Effect.scoped, Effect.provide(app))
)

it.live("a built-in screen works when it is given only the SDK", () =>
  Effect.gen(function* () {
    const sdkOnly = Layer.effectContext(Effect.context<Sdk>()).pipe(Layer.provide(app))
    yield* Effect.gen(function* () {
      yield* Testing.mount(
        compose(withProps({}))(() => (
          <Mount placement={Reactive.succeed(Placement.make({ component: Header.registered.name }))} />
        ))
      )
      yield* Testing.eventually(() => expect(document.querySelector(".head h1")?.textContent).toBe("Storm"))
    }).pipe(Effect.provide(sdkOnly))
  }).pipe(Effect.scoped)
)

const SliceWatcher = define({
  name: "test/slice-watcher",
  options: Schema.Struct({}),
  publishes: noEvents,
  view: compose(
    withProps({ options: Schema.Struct({}) }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        const latest = yield* sdk.events.latest(Storm, "SlicePicked")
        return {
          seen: Reactive.map(latest, (event) =>
            Option.match(event, { onNone: () => "none", onSome: (picked) => picked.slice })
          )
        }
      })
    )
  )((props) => <output aria-label="Seen">{props.seen}</output>)
})

it.live("the shell publishes SlicePicked on the bus when the viewer moves to another slice", () =>
  Effect.gen(function* () {
    yield* showing({ component: "test/slice-watcher" })
    const seen = yield* Testing.find("status", "Seen")
    const live = yield* Live
    yield* live.commands.slicePicked(NodeName.make("media"))
    yield* Testing.eventually(() => expect(seen.textContent).toBe("media"))
  }).pipe(Effect.scoped, Effect.provide(Client.layer([...registry, SliceWatcher.registered], layerFake, screensFake)))
)
