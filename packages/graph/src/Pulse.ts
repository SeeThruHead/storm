import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { EdgeKind } from "./Definition.ts"
import { Flow, type MessageSent } from "./Flow.ts"
import * as Queue from "./Queue.ts"

export const Liveness = Schema.Literals(["up", "asleep", "down"])

export type Liveness = typeof Liveness.Type

export const Travel = Schema.Struct({ from: NodeName, to: NodeName, along: EdgeKind })

export type Travel = typeof Travel.Type

export const Pass = Schema.Struct({ key: Schema.Finite, ...Travel.fields })

export type Pass = typeof Pass.Type

export const Pulse = Schema.Struct({
  seen: Schema.Finite,
  liveness: Schema.Record(NodeName, Liveness),
  queues: Queue.Queues,
  passes: Schema.Array(Pass),
  sent: Schema.Record(Schema.String, Schema.Finite),
  machines: Schema.Record(NodeName, Schema.String),
  travelling: Schema.Record(Schema.String, Travel)
})

export type Pulse = typeof Pulse.Type

export const recentPasses = 24

export const heldAtMost = 256

export const empty: Pulse = { seen: 0, liveness: {}, queues: {}, passes: [], sent: {}, machines: {}, travelling: {} }

export const edgeKey = (from: NodeName, to: NodeName, along: EdgeKind): string => `${along}:${from}>${to}`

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

const sent = (pulse: Pulse, flow: MessageSent): Pulse => {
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

const lost = (pulse: Pulse, id: string): Pulse => ({ ...pulse, travelling: without(pulse.travelling, id) })

const lively = (pulse: Pulse, node: NodeName, liveness: Liveness): Pulse => ({
  ...pulse,
  liveness: { ...pulse.liveness, [node]: liveness }
})

const noted = (pulse: Pulse, flow: Flow): Pulse =>
  Flow.matchOrElse(
    flow,
    {
      MessageSent: (message) => sent(pulse, message),
      LetterOpened: (letter) => arrived(pulse, letter.id),
      MessageUndelivered: (undelivered) => lost(pulse, undelivered.id),
      MessageDeadLettered: (dead) => lost(pulse, dead.id),
      NodeUp: (up) => lively(pulse, up.node, "up"),
      NodeAsleep: (asleep) => lively(pulse, asleep.node, "asleep"),
      NodeDown: (down) => lively({ ...pulse, travelling: awayFrom(pulse.travelling, down.node) }, down.node, "down"),
      MachineChanged: (change) => ({ ...pulse, machines: { ...pulse.machines, [change.machine]: change.to } })
    },
    (other) => ({ ...pulse, queues: Queue.step(pulse.queues, other) })
  )

export const step = (pulse: Pulse, flow: Flow): Pulse => ({ ...noted(pulse, flow), seen: pulse.seen + 1 })
