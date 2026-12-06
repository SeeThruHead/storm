import { describe, expect, it } from "@effect/vitest"
import { Context, Deferred, Effect, Layer, Ref, Schema, pipe } from "effect"
import { screen } from "@testing-library/dom"
import { App, Reactive, Renderer, Server, Store, UiState, View } from "spar"
import type { Element } from "spar"
import * as Spans from "spar/devtools/spans"
import * as Testing from "spar/testing"

class Broken extends Schema.TaggedError<Broken, { readonly brand: unique symbol }>()(
  "Broken",
  {},
) {}

const State = Schema.Struct({ count: Schema.Int })

class Tally extends Store.Tag<Tally>()("test/everywhere/Tally", {
  state: State,
  initialState: { count: 0 },
  actions: {
    added: Store.action(Schema.Void, (state: typeof State.Type) => ({ count: state.count + 1 })),
  },
  selectors: { count: Store.selector(Schema.Int, (state: typeof State.Type) => state.count) },
}) {}

const Counting = Effect.fn("Counting")(
  function* () {
    const tally = yield* Tally

    return { count: tally.select.count, onAdd: tally.commands.added() }
  },
  Effect.map(({ count, onAdd }) => <button onClick={onAdd}>count {count}</button>),
)

const OnlyUi = Effect.fn("OnlyUi")(
  function* () {
    const text = yield* UiState.make("text", Schema.String, "panel")

    return { text }
  },
  Effect.map(({ text }) => <p>{text}</p>),
)

const died = (): string => {
  throw "gone"
}

const DyingView = () => <p>{died()}</p>

const Row = Effect.fn("Row")(
  (props: { readonly item: Reactive.Reactive<string> }) => Effect.succeed(props),
  Effect.map(({ item }) => <li>{item}</li>),
)

const Plain = ({ text }: { readonly text: string }) => <b>{text}</b>

const Listed = Effect.fn("Listed")(
  function* () {
    const open = yield* UiState.make("open", Schema.Boolean, true)
    const rows: Element = yield* pipe(
      Reactive.succeed<ReadonlyArray<string>>(["a", "b"]),
      Reactive.mapBy(
        (item: string) => item,
        Row,
        (item) => ({ item }),
      ),
    )

    return { rows, panel: yield* pipe(open, Reactive.when(OnlyUi, {})) }
  },
  Effect.map(({ rows, panel }) => (
    <ul>
      {rows}
      {panel}
      <Plain text="plain" />
    </ul>
  )),
)

const Served = Effect.fn("Served")(
  function* () {
    const items = Reactive.succeed<ReadonlyArray<string>>(["a", "b"])
    const rowsOf = (Each: typeof Row | typeof PlainRow) =>
      pipe(
        items,
        Reactive.mapBy(
          (item: string) => item,
          Each,
          (item) => ({ item }),
        ),
      )

    return { plain: yield* rowsOf(PlainRow), built: yield* rowsOf(Row) }
  },
  Effect.map(({ plain, built }) => (
    <ul>
      {plain}
      {built}
    </ul>
  )),
)

const Owned = Tally.with(Counting)

const PlainRow = ({ item }: { readonly item: Reactive.Reactive<string> }) => <li>{item}</li>

const Adding = Effect.fn("Adding")(
  function* () {
    const items = yield* UiState.make("items", Schema.Array(Schema.String), [])
    const rowsOf = (Each: typeof Row | typeof PlainRow) =>
      pipe(
        items,
        Reactive.mapBy(
          (item: string) => item,
          Each,
          (item) => ({ item }),
        ),
      )

    return {
      plain: yield* rowsOf(PlainRow),
      built: yield* rowsOf(Row),
      onAdd: UiState.update(items, (all) => [...all, `row ${all.length}`]),
      onClear: UiState.set(items, []),
    }
  },
  Effect.map(({ plain, built, onAdd, onClear }) => (
    <div>
      <ul aria-label="plain">{plain}</ul>
      <ul aria-label="built">{built}</ul>
      <button onClick={onAdd}>add</button>
      <button onClick={onClear}>clear</button>
    </div>
  )),
)

const listed = (label: string) => screen.getByLabelText(label).textContent

const reading = (text: string) =>
  Testing.eventually(() => expect([listed("plain"), listed("built")]).toEqual([text, text]))

const Twice = Effect.fn("Twice")(
  function* () {
    return {
      parts: [
        yield* View.mount(OnlyUi, {}),
        yield* View.mount(OnlyUi, {}),
        yield* View.mount(Plain, { text: "plain" }),
      ],
    }
  },
  Effect.map(({ parts }) => <div>{parts}</div>),
)

const Floating = pipe(OnlyUi, View.provide(Layer.empty), View.portal)

const Failing = Effect.fn("Failing")(
  function* () {
    yield* UiState.make("open", Schema.Boolean, false)

    return yield* new Broken()
  },
  Effect.map((text: string) => <p>{text}</p>),
)

const Dying = Effect.fn("Dying")(
  () => Effect.die("gone"),
  Effect.map(() => <p>alive</p>),
)

const waitingOn = (until: Deferred.Deferred<void>) =>
  Effect.fn("Slow")(
    () => Deferred.await(until),
    Effect.map(() => <p>here</p>),
  )

const Sorry = ({ error }: { readonly error: Broken }) => <p>sorry, {error._tag}</p>

const Crashed = ({ defect }: { readonly defect: unknown }) => <p>crashed, {String(defect)}</p>

const Waiting = () => <p>waiting</p>

const reads = (text: string) =>
  Testing.eventually(() => expect(document.body.textContent).toContain(text))

describe("an Effect component", () => {
  it.live("goes where rows, when and a tag go, beside a plain view", () =>
    Effect.andThen(Testing.mount(Listed), reads("abpanelplain")),
  )

  it.live("goes through a store's with", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Owned)
      yield* Testing.click("button", "count 0")
      yield* Testing.find("button", "count 1")
    }),
  )

  it.live("is a row as a plain view is, in a list that starts empty, fills, and is cleared", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Adding)
      yield* reading("")
      yield* Testing.click("button", "add")
      yield* Testing.click("button", "add")
      yield* reading("row 0row 1")
      yield* Testing.click("button", "clear")
      yield* reading("")
      yield* Testing.click("button", "add")
      yield* reading("row 0")
    }),
  )

  it.live("is a row a server draws, as a plain view is", () =>
    Effect.gen(function* () {
      const html = yield* Server.renderToString(Served, { layer: Renderer.html })

      expect(html.replaceAll(/<!--.*?-->/g, "")).toContain(
        "<li>a</li><li>b</li><li>a</li><li>b</li>",
      )
    }),
  )

  it.live("is placed by View.mount, with a place and UI state of its own", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Twice)
      yield* reads("panelpanelplain")
    }),
  )

  it.live("is said by file and line when it crashes, a plain view too", () =>
    Effect.gen(function* () {
      const reports = yield* Ref.make<ReadonlyArray<string>>([])
      const reporter = (_defect: unknown, where: { readonly at: string }) =>
        Ref.update(reports, (all) => [...all, where.at])

      const guarded = (part: View.Mountable<App.NoProps>) =>
        Effect.provideService(
          Testing.mount(pipe(part, View.crash(Crashed))),
          App.CrashReporter,
          reporter,
        )

      yield* guarded(Dying)
      yield* guarded(DyingView)
      yield* Testing.eventually(() => expect(screen.getAllByText("crashed, gone")).toHaveLength(2))

      expect(yield* Ref.get(reports)).toEqual([
        expect.stringMatching(/^test\/effectComponentsEverywhere\.test\.tsx:\d+:\d+$/),
        expect.stringMatching(/^test\/effectComponentsEverywhere\.test\.tsx:\d+:\d+$/),
      ])
    }),
  )

  it.live("is named in the span of a click on what it drew", () =>
    Effect.gen(function* () {
      const spans = yield* Layer.build(Spans.layer())
      const buffer = Context.get(spans, Spans.SpanBuffer)

      yield* Effect.provide(Testing.mount(Owned), spans)
      yield* Testing.click("button", "count 0")
      yield* Testing.find("button", "count 1")

      const click = buffer.recent().find((span) => span.name === "on click")

      expect(click?.attributes["spar.view"]).toBe("Counting")
    }),
  )

  it.live("goes through portal, branch and provide", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Floating)
      yield* reads("panel")
      yield* Testing.mount(
        pipe(
          Listed,
          View.branch<App.NoProps>(() => true, OnlyUi),
        ),
      )
      yield* reads("panelpanel")
    }),
  )

  it.live("has its failure shown by a plain view", () =>
    Effect.andThen(
      Testing.mount(pipe(Failing, View.recover(Broken, Sorry))),
      reads("sorry, Broken"),
    ),
  )

  it.live("has its crash shown by a plain view", () =>
    Effect.andThen(Testing.mount(pipe(Dying, View.crash(Crashed))), reads("crashed, gone")),
  )

  it.live("has a plain view in its place until it is ready", () =>
    Effect.gen(function* () {
      const until = yield* Deferred.make<void>()

      yield* Testing.mount(pipe(waitingOn(until), View.pending(Waiting)))
      yield* reads("waiting")
      yield* Deferred.succeed(until, undefined)
      yield* reads("here")
    }),
  )

  it.live("needs nothing from the layer when all it needs is its own place", () =>
    Effect.gen(function* () {
      const target = yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(document.createElement("div"))),
        (node) => Effect.sync(() => node.remove()),
      )

      yield* Effect.forkScoped(App.mount(OnlyUi, { target, layer: Layer.empty }))
      yield* reads("panel")
    }).pipe(Effect.scoped),
  )
})
