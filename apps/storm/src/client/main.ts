import "@storm/design-system/styles.css"
import "@xterm/xterm/css/xterm.css"
import "./styles.css"
import { DevTools } from "@effect/ui-devtools"
import { shane } from "@storm/terminal/Look.ts"
import * as Xterm from "@storm/terminal/Xterm.ts"
import { Effect, Layer } from "effect"
import { BrowserHost } from "effect/ui/html"
import { socketPath } from "@storm/framework/RpcPaths.ts"
import { builtins } from "./builtins/index.ts"
import * as Client from "./shell/Client.ts"
import { isPrefix } from "./shell/Keys.ts"
import { Shell } from "./shell/Shell.ts"
import { StormApi } from "./shell/StormApi.ts"

const socketUrl = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${socketPath}`

const app = Layer.unwrap(
  Effect.map(Effect.fromNullishOr(document.getElementById("root")), (root) => BrowserHost.mount(Shell, {}, root))
).pipe(
  Layer.provide(DevTools.layer()),
  Layer.provide(
    Client.layer({
      registry: builtins,
      api: StormApi.layerSocket(socketUrl),
      screens: Xterm.layer({ look: shane, reserved: isPrefix })
    })
  )
)

Layer.launch(app).pipe(Effect.runFork)
