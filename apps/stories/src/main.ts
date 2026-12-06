import "@storm/design-system/styles.css"
import "./stories.css"
import { Effect } from "effect"
import { App, Router } from "spar"
import { Stories } from "./Stories.tsx"
import { applyTheme } from "./theme.ts"

const program = Effect.gen(function* () {
  const target = yield* Effect.fromNullishOr(document.getElementById("root"))
  yield* applyTheme

  return yield* App.mount(Stories, { target, layer: Router.Router.layerBrowser })
})

Effect.runFork(program)
