import "@storm/design-system/styles.css"
import "./styles.css"
import { Effect } from "effect"
import { App } from "spar"
import { builtins } from "./builtins/index.ts"
import * as Client from "./shell/Client.ts"
import { Shell } from "./shell/Shell.tsx"
import { StormApi } from "./shell/StormApi.ts"

const program = Effect.gen(function* () {
  const target = yield* Effect.fromNullishOr(document.getElementById("root"))
  const layer = Client.layer(builtins, StormApi.layerHttp(`${location.origin}/rpc`))

  return yield* App.mount(Shell, { target, layer })
})

Effect.runFork(program)
