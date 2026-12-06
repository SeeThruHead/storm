import { ArtifactsActions } from "@storm/artifacts/Actions.ts"
import { CommsActions } from "@storm/comms/Actions.ts"
import { GraphActions } from "@storm/graph/Actions.ts"
import { IdentityActions } from "@storm/identity/Actions.ts"
import { InboxActions } from "@storm/inbox/Actions.ts"
import { SessionsActions } from "@storm/sessions/Actions.ts"
import { TerminalActions } from "@storm/sessions/TerminalActions.ts"
import { TimelineActions } from "@storm/timeline/Actions.ts"
import { WorkActions } from "@storm/work/Actions.ts"
import { PerformanceActions } from "@storm/framework/PerformanceActions.ts"
import { Identified } from "@storm/framework/Identity.ts"
import type { RpcGroup } from "effect/rpc"

export const groups = [
  GraphActions,
  CommsActions,
  WorkActions,
  ArtifactsActions,
  TimelineActions,
  InboxActions,
  IdentityActions,
  SessionsActions,
  TerminalActions,
  PerformanceActions
] as const

export const actions = GraphActions.merge(
  CommsActions,
  WorkActions,
  ArtifactsActions,
  TimelineActions,
  InboxActions,
  IdentityActions,
  SessionsActions,
  TerminalActions,
  PerformanceActions
).middleware(Identified)

export type Actions = RpcGroup.Rpcs<typeof actions>
