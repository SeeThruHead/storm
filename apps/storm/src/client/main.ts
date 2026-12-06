import "./styles.css"
import { Effect, Layer } from "effect"
import { App } from "spar"
import { HomePage } from "./pages/Home/HomePage.tsx"

const program = Effect.gen(function* () {
  const target = yield* Effect.fromNullishOr(document.getElementById("root"))

  return yield* App.mount(HomePage, { target, layer: Layer.empty })
})

Effect.runFork(program)
