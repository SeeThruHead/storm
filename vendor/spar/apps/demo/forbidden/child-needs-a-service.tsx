import { Effect, Layer } from "effect"
import { App } from "spar"
import { CounterStore } from "../src/counter/CounterStore.ts"

const CountLabel = Effect.fn("CountLabel")(
  function* () {
    const store = yield* CounterStore

    return { count: store.select.count }
  },
  Effect.map((props) => <output>{props.count}</output>),
)

const Page = () => (
  <main>
    <h1>Counter</h1>
    <CountLabel />
  </main>
)

export const program = App.mount(Page, { target: document.body, layer: Layer.empty })
