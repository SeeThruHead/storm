import type { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Flow, type MessageSent } from "./Flow.ts"
import * as Queue from "./Queue.ts"

export const WaitingAt = Schema.Struct({
  letters: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  items: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
})

export type WaitingAt = typeof WaitingAt.Type

export type Waiting = {
  readonly letters: Readonly<Record<NodeName, ReadonlyArray<MessageId>>>
  readonly queues: Queue.Queues
  readonly sent: Readonly<Record<MessageId, MessageSent>>
}

export const none: Waiting = { letters: {}, queues: {}, sent: {} }

const lettersFor = (waiting: Waiting, node: NodeName): ReadonlyArray<MessageId> => waiting.letters[node] ?? []

const posted = (waiting: Waiting, node: NodeName, id: MessageId): Waiting =>
  lettersFor(waiting, node).includes(id)
    ? waiting
    : { ...waiting, letters: { ...waiting.letters, [node]: [...lettersFor(waiting, node), id] } }

const written = (waiting: Waiting, message: MessageSent, id: MessageId): Waiting => {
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

export const unopened = (waiting: Waiting): ReadonlyArray<MessageSent> =>
  Object.values(waiting.letters)
    .flat()
    .flatMap((id) => {
      const message = waiting.sent[id]

      return message === undefined ? [] : [message]
    })

export const step = (waiting: Waiting, flow: Flow): Waiting =>
  Flow.matchOrElse(
    flow,
    {
      MessageSent: (sent) => (sent.id === undefined ? waiting : written(waiting, sent, sent.id)),
      MessageResent: (resent) => posted(waiting, resent.to, resent.id),
      LetterOpened: (letter) => opened(waiting, letter.node, letter.id),
      MessageDeadLettered: (dead) => putAside(waiting, dead.to, dead.id)
    },
    (other) => ({ ...waiting, queues: Queue.step(waiting.queues, other) })
  )

export const at = (waiting: Waiting, node: NodeName): WaitingAt => ({
  letters: lettersFor(waiting, node).length,
  items: Queue.entriesIn(waiting.queues, node).length
})
