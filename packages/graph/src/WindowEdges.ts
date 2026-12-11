import type { KeyReused } from "@storm/framework/KeyReused.ts"
import * as Once from "@storm/framework/Once.ts"
import type { ActionKey } from "@storm/kernel/Ids.ts"
import { SendFromWindow } from "./Actions.ts"
import { everyTime } from "./Graph.ts"
import type { EachEdge, WindowEdge } from "./Graph.ts"
import { Message } from "./NodeKind.ts"

const deliveredOnce = Once.keyedStep(SendFromWindow._tag, Message)

const stepName = (edge: WindowEdge) => `${edge.along}/${edge.to}`

export const edgesOnce = (key: ActionKey | undefined): EachEdge<KeyReused, Once.ActionKeys> =>
  key === undefined ? everyTime : (edge, send) => deliveredOnce({ key, name: stepName(edge) }, send)
