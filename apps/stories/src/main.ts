import "@storm/design-system/styles.css"
import "./stories.css"
import { Effect, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { Stories } from "./Stories.ts"
import { applyTheme } from "./theme.ts"

const program = Effect.gen(function* () {
  const target = yield* Effect.fromNullishOr(document.getElementById("root"))
  yield* applyTheme

  return yield* Layer.launch(BrowserHost.mount(Stories, { path: location.pathname }, target))
})

Effect.runFork(program)
