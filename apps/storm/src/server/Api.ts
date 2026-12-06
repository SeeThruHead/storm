import { ArtifactsActions } from "@storm/artifacts/Actions.ts"
import * as Artifacts from "@storm/artifacts/Handlers.ts"
import { CommsActions } from "@storm/comms/Actions.ts"
import * as Comms from "@storm/comms/Handlers.ts"
import * as Server from "@storm/framework/Server.ts"
import { GraphActions } from "@storm/graph/Actions.ts"
import * as Graph from "@storm/graph/Handlers.ts"
import { InboxActions } from "@storm/inbox/Actions.ts"
import * as Inbox from "@storm/inbox/Handlers.ts"
import { SessionsActions } from "@storm/sessions/Actions.ts"
import * as Sessions from "@storm/sessions/Handlers.ts"
import { TerminalActions } from "@storm/sessions/TerminalActions.ts"
import * as Terminals from "@storm/sessions/TerminalHandlers.ts"
import { TimelineActions } from "@storm/timeline/Actions.ts"
import * as Timeline from "@storm/timeline/Handlers.ts"
import { WorkActions } from "@storm/work/Actions.ts"
import * as Work from "@storm/work/Handlers.ts"
import { Layer } from "effect"

export const actions = GraphActions.merge(
  CommsActions,
  WorkActions,
  ArtifactsActions,
  TimelineActions,
  InboxActions,
  SessionsActions,
  TerminalActions
)

export const handlers = Layer.mergeAll(
  Graph.handlers,
  Comms.handlers,
  Work.handlers,
  Artifacts.handlers,
  Timeline.handlers,
  Inbox.handlers,
  Sessions.handlers,
  Terminals.handlers
)

export const routes = Server.layer(actions).pipe(Layer.provide(handlers))

export const groups = [
  GraphActions,
  CommsActions,
  WorkActions,
  ArtifactsActions,
  TimelineActions,
  InboxActions,
  SessionsActions,
  TerminalActions
] as const
