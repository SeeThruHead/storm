import "@storm/design-system/styles.css"
import "@xterm/xterm/css/xterm.css"
import "./styles.css"
import { shane } from "@storm/terminal/Look.ts"
import * as Xterm from "@storm/terminal/Xterm.ts"
import { Effect } from "effect"
import { App } from "spar"
import { install } from "spar/devtools/client"
import { builtins } from "./builtins/index.ts"
import * as Client from "./shell/Client.ts"
import { isPrefix } from "./shell/Keys.ts"
import { Shell } from "./shell/Shell.tsx"
import { StormApi } from "./shell/StormApi.ts"
import { socketPath } from "@storm/framework/RpcPaths.ts"

const program = Effect.gen(function* () {
  const target = yield* Effect.fromNullishOr(document.getElementById("root"))

  const layer = Client.layer(
    builtins,
    StormApi.layerSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${socketPath}`),
    Xterm.layer({ look: shane, reserved: isPrefix })
  )

  return yield* App.mount(Shell, { target, layer })
})

install()

Effect.runFork(program)
