import type { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import type { Flow } from "./Flow.ts"
import * as Queue from "./Queue.ts"

export const WaitingAt = Schema.Struct({
  letters: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  items: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
})
export type WaitingAt = typeof WaitingAt.Type

export type Waiting = {
  readonly letters: Readonly<Record<NodeName, ReadonlyArray<MessageId>>>
  readonly queues: Queue.Queues
}

export const none: Waiting = { letters: {}, queues: {} }

const lettersFor = (waiting: Waiting, node: NodeName): ReadonlyArray<MessageId> => waiting.letters[node] ?? []

const posted = (waiting: Waiting, node: NodeName, id: MessageId): Waiting =>
  lettersFor(waiting, node).includes(id)
    ? waiting
    : { ...waiting, letters: { ...waiting.letters, [node]: [...lettersFor(waiting, node), id] } }

const opened = (waiting: Waiting, node: NodeName, id: MessageId): Waiting => ({
  ...waiting,
  letters: { ...waiting.letters, [node]: lettersFor(waiting, node).filter((one) => one !== id) }
})

export const step = (waiting: Waiting, flow: Flow): Waiting => {
  if (flow._tag === "MessageSent") return flow.id === undefined ? waiting : posted(waiting, flow.to, flow.id)
  if (flow._tag === "MessageResent") return posted(waiting, flow.to, flow.id)
  if (flow._tag === "LetterOpened") return opened(waiting, flow.node, flow.id)
  if (flow._tag === "MessageDeadLettered") return opened(waiting, flow.to, flow.id)

  return { ...waiting, queues: Queue.step(waiting.queues, flow) }
}

export const at = (waiting: Waiting, node: NodeName): WaitingAt => ({
  letters: lettersFor(waiting, node).length,
  items: Queue.entriesIn(waiting.queues, node).length
})
