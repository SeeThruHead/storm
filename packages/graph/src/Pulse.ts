import type { NodeName } from "@storm/kernel/Ids.ts"
import type { EdgeKind } from "./Definition.ts"
import type { Flow } from "./Flow.ts"
import * as Queue from "./Queue.ts"

export type Liveness = "up" | "asleep" | "down"

export type Pass = {
  readonly key: number
  readonly from: NodeName
  readonly to: NodeName
  readonly along: EdgeKind
}

export type Pulse = {
  readonly seen: number
  readonly liveness: Readonly<Record<NodeName, Liveness>>
  readonly queues: Queue.Queues
  readonly passes: ReadonlyArray<Pass>
  readonly sent: Readonly<Record<string, number>>
  readonly machines: Readonly<Record<NodeName, string>>
}

export const recentPasses = 24

export const empty: Pulse = { seen: 0, liveness: {}, queues: {}, passes: [], sent: {}, machines: {} }

export const edgeKey = (from: NodeName, to: NodeName, along: EdgeKind): string => `${along}:${from}>${to}`

type LivenessFlow = Extract<Flow, { readonly _tag: "NodeUp" | "NodeAsleep" | "NodeDown" }>

const livenessOf: Readonly<Record<LivenessFlow["_tag"], Liveness>> = {
  NodeUp: "up",
  NodeAsleep: "asleep",
  NodeDown: "down"
}

const isLiveness = (flow: Flow): flow is LivenessFlow => flow._tag in livenessOf

const passed = (pulse: Pulse, pass: Pass): Pulse => {
  const key = edgeKey(pass.from, pass.to, pass.along)

  return {
    ...pulse,
    passes: [...pulse.passes, pass].slice(-recentPasses),
    sent: { ...pulse.sent, [key]: (pulse.sent[key] ?? 0) + 1 }
  }
}

const noted = (pulse: Pulse, flow: Flow): Pulse => {
  if (flow._tag === "MessageSent") {
    return passed(pulse, { key: pulse.seen, from: flow.from, to: flow.to, along: flow.along })
  }
  if (flow._tag === "MachineChanged") {
    return { ...pulse, machines: { ...pulse.machines, [flow.machine]: flow.to } }
  }
  if (isLiveness(flow)) {
    return { ...pulse, liveness: { ...pulse.liveness, [flow.node]: livenessOf[flow._tag] } }
  }

  return { ...pulse, queues: Queue.step(pulse.queues, flow) }
}

export const step = (pulse: Pulse, flow: Flow): Pulse => ({ ...noted(pulse, flow), seen: pulse.seen + 1 })
