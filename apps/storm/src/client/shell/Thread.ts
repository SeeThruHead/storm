import { MessageSent } from "@storm/graph/Flow.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { DateTime, Schema } from "effect"

export type MessageSent = typeof MessageSent.Type

export const Outgoing = Schema.Struct({
  key: Schema.String,
  text: Schema.NonEmptyString,
  failed: Schema.NullOr(Schema.String)
})
export type Outgoing = typeof Outgoing.Type

export type Said = {
  readonly _tag: "Said"
  readonly key: string
  readonly who: NodeName
  readonly text: string
  readonly at: DateTime.Utc
  readonly mine: boolean
}

export type Call = { readonly key: string; readonly tool: string; readonly summary: string }

export type Tools = { readonly _tag: "Tools"; readonly key: string; readonly calls: ReadonlyArray<Call> }

export type Sending = {
  readonly _tag: "Sending"
  readonly key: string
  readonly text: string
  readonly failed: string | null
}

export type ChatItem = Said | Tools | Sending

type Timed = { readonly at: DateTime.Utc; readonly item: Said | Tools }

export const messageKey = (message: MessageSent): string =>
  message.id ?? `${message.from}>${message.to}@${DateTime.toEpochMillis(message.at)}`

const between = (message: MessageSent, one: NodeName, other: NodeName): boolean =>
  (message.from === one && message.to === other) || (message.from === other && message.to === one)

const touches =
  (window: NodeName, agent: NodeName | null) =>
  (message: MessageSent): boolean =>
    agent === null ? message.from === window || message.to === window : between(message, window, agent)

const said =
  (window: NodeName) =>
  (message: MessageSent): Timed => ({
    at: message.at,
    item: {
      _tag: "Said",
      key: messageKey(message),
      who: message.from,
      text: message.text,
      at: message.at,
      mine: message.from === window
    }
  })

export type Transcript = { readonly agent: NodeName | null; readonly entries: ReadonlyArray<TranscriptEntry> }

export const noTranscript: Transcript = { agent: null, entries: [] }

const fromEntry =
  (agent: NodeName) =>
  (entry: TranscriptEntry): ReadonlyArray<Timed> => {
    if (entry._tag === "AgentTurn") {
      return [
        { at: entry.at, item: { _tag: "Said", key: entry.id, who: agent, text: entry.text, at: entry.at, mine: false } }
      ]
    }
    if (entry._tag === "ToolCall") {
      return [
        {
          at: entry.at,
          item: { _tag: "Tools", key: entry.id, calls: [{ key: entry.id, tool: entry.tool, summary: entry.summary }] }
        }
      ]
    }
    return []
  }

const fromTranscript = (transcript: Transcript): ReadonlyArray<Timed> =>
  transcript.agent === null ? [] : transcript.entries.flatMap(fromEntry(transcript.agent))

const byTime = (left: Timed, right: Timed): number => DateTime.Order(left.at, right.at)

const folded = (items: ReadonlyArray<Said | Tools>, next: Said | Tools): ReadonlyArray<Said | Tools> => {
  const last = items.at(-1)
  if (next._tag !== "Tools" || last?._tag !== "Tools") return [...items, next]
  return [...items.slice(0, -1), { ...last, calls: [...last.calls, ...next.calls] }]
}

const sending = (outgoing: Outgoing): Sending => ({
  _tag: "Sending",
  key: outgoing.key,
  text: outgoing.text,
  failed: outgoing.failed
})

export const thread = (
  window: NodeName,
  messages: ReadonlyArray<MessageSent>,
  transcript: Transcript,
  outbox: ReadonlyArray<Outgoing>
): ReadonlyArray<ChatItem> => [
  ...[...messages.filter(touches(window, transcript.agent)).map(said(window)), ...fromTranscript(transcript)]
    .toSorted(byTime)
    .map((timed) => timed.item)
    .reduce(folded, []),
  ...outbox.map(sending)
]

export const isMessageSent = (flow: { readonly _tag: string }): flow is MessageSent => flow._tag === "MessageSent"
