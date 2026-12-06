import { Effect, Layer, Schema } from "effect"
import { App, Reactive, Renderer, Server, Store, UiState } from "spar"

const Count = Schema.Struct({ count: Schema.Int })

type Count = typeof Count.Type

class Counting extends Store.Tag<Counting>()("fixtures/Counting", {
  state: Count,
  initialState: { count: 0 },
  actions: {
    added: Store.action(Schema.Void, (state: Count): Count => ({ count: state.count + 1 })),
  },
  selectors: { count: Store.selector(Schema.Int, (state: Count) => state.count) },
}) {}

const opening = Effect.map(UiState.make("open", Schema.Boolean, false), (open) => ({
  open: Reactive.map(open, String),
  onOpen: UiState.update(open, (shown) => !shown),
}))

const counting = Effect.map(Counting, (store) => ({
  count: store.select.count,
  onAdd: store.commands.added(),
}))

const Apples = Effect.fn("Apples")(
  function* () {
    return { ...(yield* opening), ...(yield* counting) }
  },
  Effect.map((props) => (
    <section>
      <output>{props.open}</output>
      <output>{props.count}</output>
      <button onClick={props.onOpen}>Open apples</button>
      <button onClick={props.onAdd}>Add apples</button>
    </section>
  )),
)

const Pears = Effect.fn("Pears")(
  function* () {
    return { ...(yield* opening), ...(yield* counting) }
  },
  Effect.map((props) => (
    <section>
      <output>{props.open}</output>
      <output>{props.count}</output>
      <button onClick={props.onOpen}>Open pears</button>
      <button onClick={props.onAdd}>Add pears</button>
    </section>
  )),
)

const Plums = Effect.fn("Plums")(
  function* () {
    return yield* opening
  },
  Effect.map((props) => (
    <section>
      <output>{props.open}</output>
      <button onClick={props.onOpen}>Open plums</button>
    </section>
  )),
)

const OwnApples = Counting.with(Apples)

const OwnPears = Counting.with(Pears)

const Page = Effect.fn("Page")(() =>
  Effect.sync(() => (
    <main>
      <OwnApples />
      <OwnPears />
      <Plums />
      <Plums />
    </main>
  )),
)

export const rendered = Effect.map(Server.render(Page, { layer: Renderer.html }), ({ state }) => ({
  stores: Object.keys(state.stores),
  ui: state.ui.map((piece) => `${piece.path.join(" / ")}: ${piece.name}`),
}))

export const mounted = (target: HTMLElement) => App.mount(Page, { target, layer: Layer.empty })
