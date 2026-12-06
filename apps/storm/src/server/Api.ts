import * as Artifacts from "@storm/artifacts/Handlers.ts"
import * as Comms from "@storm/comms/Handlers.ts"
import * as Performance from "@storm/framework/Performance.ts"
import * as Server from "@storm/framework/Server.ts"
import * as Graph from "@storm/graph/Handlers.ts"
import * as Identity from "@storm/identity/Handlers.ts"
import * as LoginPage from "@storm/identity/LoginPage.ts"

import * as Inbox from "@storm/inbox/Handlers.ts"
import * as Sessions from "@storm/sessions/Handlers.ts"
import * as Terminals from "@storm/sessions/TerminalHandlers.ts"
import * as Timeline from "@storm/timeline/Handlers.ts"
import * as Work from "@storm/work/Handlers.ts"
import { Layer } from "effect"
import { actions } from "../contract.ts"

export const handlers = Layer.mergeAll(
  Graph.handlers,
  Comms.handlers,
  Work.handlers,
  Artifacts.handlers,
  Timeline.handlers,
  Inbox.handlers,
  Identity.handlers,
  Sessions.handlers,
  Terminals.handlers,
  Performance.handlers,
  Identity.handlers
)

export const routes = Layer.merge(Server.layer(actions).pipe(Layer.provide(handlers)), LoginPage.routes)
