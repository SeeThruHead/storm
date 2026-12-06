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

export type Travel = Omit<Pass, "key">

export type Pulse = {
  readonly seen: number
  readonly liveness: Readonly<Record<NodeName, Liveness>>
  readonly queues: Queue.Queues
  readonly passes: ReadonlyArray<Pass>
  readonly sent: Readonly<Record<string, number>>
  readonly machines: Readonly<Record<NodeName, string>>
  readonly travelling: Readonly<Record<string, Travel>>
}

export const recentPasses = 24

export const heldAtMost = 256

export const empty: Pulse = { seen: 0, liveness: {}, queues: {}, passes: [], sent: {}, machines: {}, travelling: {} }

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

const without = (travelling: Pulse["travelling"], id: string): Pulse["travelling"] =>
  Object.fromEntries(Object.entries(travelling).filter(([other]) => other !== id))

const awayFrom = (travelling: Pulse["travelling"], node: NodeName): Pulse["travelling"] =>
  Object.fromEntries(Object.entries(travelling).filter(([, travel]) => travel.from !== node && travel.to !== node))

const sent = (pulse: Pulse, flow: Extract<Flow, { readonly _tag: "MessageSent" }>): Pulse => {
  const travel: Travel = { from: flow.from, to: flow.to, along: flow.along }
  if (flow.id === undefined) return passed(pulse, { key: pulse.seen, ...travel })

  return {
    ...pulse,
    travelling: Object.fromEntries([...Object.entries(pulse.travelling), [flow.id, travel]].slice(-heldAtMost))
  }
}

const arrived = (pulse: Pulse, id: string): Pulse => {
  const travel = pulse.travelling[id]
  if (travel === undefined) return pulse

  return passed({ ...pulse, travelling: without(pulse.travelling, id) }, { key: pulse.seen, ...travel })
}

const noted = (pulse: Pulse, flow: Flow): Pulse => {
  if (flow._tag === "MessageSent") return sent(pulse, flow)
  if (flow._tag === "LetterOpened") return arrived(pulse, flow.id)
  if (flow._tag === "MessageUndelivered" || flow._tag === "MessageDeadLettered") {
    return { ...pulse, travelling: without(pulse.travelling, flow.id) }
  }
  if (flow._tag === "NodeDown")
    return {
      ...pulse,
      travelling: awayFrom(pulse.travelling, flow.node),
      liveness: { ...pulse.liveness, [flow.node]: "down" }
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
