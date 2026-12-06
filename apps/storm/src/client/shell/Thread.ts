import { MessageSent } from "@storm/graph/Flow.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { DateTime, Option, Schema } from "effect"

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

export type Transcript = { readonly agent: NodeName | null; readonly entries: ReadonlyArray<TranscriptEntry> }

export const noTranscript: Transcript = { agent: null, entries: [] }

const decodeTold = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ text: Schema.NonEmptyString })))

export const messageKey = (message: MessageSent): string =>
  message.id ?? `${message.from}>${message.to}@${DateTime.toEpochMillis(message.at)}`

const between = (message: MessageSent, one: NodeName, other: NodeName): boolean =>
  (message.from === one && message.to === other) || (message.from === other && message.to === one)

const touches =
  (window: NodeName, agent: NodeName | null) =>
  (message: MessageSent): boolean =>
    agent === null ? message.from === window || message.to === window : between(message, window, agent)

const tellTool = (window: NodeName): string => `tell_${window.replaceAll("-", "_")}`

const said = (key: string, who: NodeName, text: string, at: DateTime.Utc, mine: boolean): Timed => ({
  at,
  item: { _tag: "Said", key, who, text, at, mine }
})

const fromMessage =
  (window: NodeName) =>
  (message: MessageSent): Timed =>
    said(messageKey(message), message.from, message.text, message.at, message.from === window)

const tools = (entry: Extract<TranscriptEntry, { readonly _tag: "ToolCall" }>): Timed => ({
  at: entry.at,
  item: { _tag: "Tools", key: entry.id, calls: [{ key: entry.id, tool: entry.tool, summary: entry.summary }] }
})

const fromEntry =
  (window: NodeName, agent: NodeName) =>
  (entry: TranscriptEntry): ReadonlyArray<Timed> => {
    if (entry._tag === "AgentTurn") return [said(entry.id, agent, entry.text, entry.at, false)]
    if (entry._tag === "UserTurn") {
      const prefix = `${window}: `
      return entry.text.startsWith(prefix)
        ? [said(entry.id, window, entry.text.slice(prefix.length), entry.at, true)]
        : []
    }
    if (entry.tool !== tellTool(window)) return [tools(entry)]
    return Option.match(decodeTold(entry.summary), {
      onNone: () => [tools(entry)],
      onSome: (told) => [said(`${entry.id}-told`, agent, told.text, entry.at, false), tools(entry)]
    })
  }

const fromTranscript = (window: NodeName, transcript: Transcript): ReadonlyArray<Timed> =>
  transcript.agent === null ? [] : transcript.entries.flatMap(fromEntry(window, transcript.agent))

const voice = (item: Said): string => `${item.mine ? "" : item.who}\u0000${item.text}`

const voices = (timed: ReadonlyArray<Timed>): ReadonlyArray<string> =>
  timed.flatMap(({ item }) => (item._tag === "Said" ? [voice(item)] : []))

const countOf = (all: ReadonlyArray<string>, one: string): number => all.filter((each) => each === one).length

const byTime = (left: Timed, right: Timed): number => DateTime.Order(left.at, right.at)

type Uncovered = { readonly seen: ReadonlyArray<string>; readonly kept: ReadonlyArray<Timed> }

const uncovered =
  (covered: ReadonlyArray<string>) =>
  (so: Uncovered, next: Timed): Uncovered => {
    if (next.item._tag !== "Said") return so
    const heard = voice(next.item)
    const seen = [...so.seen, heard]
    return countOf(seen, heard) > countOf(covered, heard) ? { seen, kept: [...so.kept, next] } : { ...so, seen }
  }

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
): ReadonlyArray<ChatItem> => {
  const recorded = fromTranscript(window, transcript)
  const live = messages
    .filter(touches(window, transcript.agent))
    .map(fromMessage(window))
    .toSorted(byTime)
    .reduce(uncovered(voices(recorded)), { seen: [], kept: [] }).kept

  return [
    ...[...recorded, ...live]
      .toSorted(byTime)
      .map((timed) => timed.item)
      .reduce(folded, []),
    ...outbox.map(sending)
  ]
}

export const isMessageSent = (flow: { readonly _tag: string }): flow is MessageSent => flow._tag === "MessageSent"
