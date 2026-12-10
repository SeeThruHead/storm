import type { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import type { Flow } from "./Flow.ts"
import * as Queue from "./Queue.ts"

export const WaitingAt = Schema.Struct({
  letters: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  items: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
})
export type WaitingAt = typeof WaitingAt.Type

type Sent = Extract<Flow, { readonly _tag: "MessageSent" }>

export type Waiting = {
  readonly letters: Readonly<Record<NodeName, ReadonlyArray<MessageId>>>
  readonly queues: Queue.Queues
  readonly sent: Readonly<Record<MessageId, Sent>>
}

export const none: Waiting = { letters: {}, queues: {}, sent: {} }

const lettersFor = (waiting: Waiting, node: NodeName): ReadonlyArray<MessageId> => waiting.letters[node] ?? []

const posted = (waiting: Waiting, node: NodeName, id: MessageId): Waiting =>
  lettersFor(waiting, node).includes(id)
    ? waiting
    : { ...waiting, letters: { ...waiting.letters, [node]: [...lettersFor(waiting, node), id] } }

const written = (waiting: Waiting, message: Sent, id: MessageId): Waiting => {
  const held = posted(waiting, message.to, id)

  return { ...held, sent: { ...held.sent, [id]: message } }
}

const putAside = (waiting: Waiting, node: NodeName, id: MessageId): Waiting => ({
  ...waiting,
  letters: { ...waiting.letters, [node]: lettersFor(waiting, node).filter((one) => one !== id) }
})

const opened = (waiting: Waiting, node: NodeName, id: MessageId): Waiting => ({
  ...putAside(waiting, node, id),
  sent: Object.fromEntries(Object.entries(waiting.sent).filter(([held]) => held !== id))
})

export const unopened = (waiting: Waiting): ReadonlyArray<Sent> =>
  Object.values(waiting.letters)
    .flat()
    .flatMap((id) => {
      const message = waiting.sent[id]
      return message === undefined ? [] : [message]
    })

export const step = (waiting: Waiting, flow: Flow): Waiting => {
  if (flow._tag === "MessageSent") return flow.id === undefined ? waiting : written(waiting, flow, flow.id)
  if (flow._tag === "MessageResent") return posted(waiting, flow.to, flow.id)
  if (flow._tag === "LetterOpened") return opened(waiting, flow.node, flow.id)
  if (flow._tag === "MessageDeadLettered") return putAside(waiting, flow.to, flow.id)

  return { ...waiting, queues: Queue.step(waiting.queues, flow) }
}

export const at = (waiting: Waiting, node: NodeName): WaitingAt => ({
  letters: lettersFor(waiting, node).length,
  items: Queue.entriesIn(waiting.queues, node).length
})
