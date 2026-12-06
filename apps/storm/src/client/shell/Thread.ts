import { MessageSent } from "@storm/graph/Flow.ts"
import type { EntryId, NodeName, SessionId } from "@storm/kernel/Ids.ts"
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

export type Ask = {
  readonly _tag: "Ask"
  readonly key: string
  readonly entry: EntryId
  readonly who: NodeName
  readonly at: DateTime.Utc
  readonly question: string
  readonly options: ReadonlyArray<string>
  readonly answer: string | null
}

export type Secret = {
  readonly _tag: "Secret"
  readonly key: string
  readonly entry: EntryId
  readonly who: NodeName
  readonly at: DateTime.Utc
  readonly name: string
  readonly reason: string
  readonly path: string
  readonly stored: boolean
}
export type ChatItem = Said | Tools | Ask | Secret | Sending

type Recorded = Exclude<ChatItem, Sending>

type Timed = { readonly at: DateTime.Utc; readonly item: Recorded }

export type Transcript = {
  readonly agent: NodeName | null
  readonly session: SessionId | null
  readonly entries: ReadonlyArray<TranscriptEntry>
}

export const noTranscript: Transcript = { agent: null, session: null, entries: [] }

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

type Context = {
  readonly window: NodeName
  readonly agent: NodeName
  readonly entries: ReadonlyArray<TranscriptEntry>
}

const answerTo = (entries: ReadonlyArray<TranscriptEntry>, question: EntryId): string | null =>
  entries.flatMap((entry) => (entry._tag === "Answered" && entry.question === question ? [entry.answer] : [])).at(0) ??
  null

const isStored = (entries: ReadonlyArray<TranscriptEntry>, request: EntryId): boolean =>
  entries.some((entry) => entry._tag === "SecretStored" && entry.request === request)

const userTurn = (window: NodeName, entry: Extract<TranscriptEntry, { readonly _tag: "UserTurn" }>) => {
  const prefix = `${window}: `
  return entry.text.startsWith(prefix) ? [said(entry.id, window, entry.text.slice(prefix.length), entry.at, true)] : []
}

const toolCall = ({ window, agent }: Context, entry: Extract<TranscriptEntry, { readonly _tag: "ToolCall" }>) => {
  if (entry.tool !== tellTool(window)) return [tools(entry)]
  return Option.match(decodeTold(entry.summary), {
    onNone: () => [tools(entry)],
    onSome: (told) => [said(`${entry.id}-told`, agent, told.text, entry.at, false), tools(entry)]
  })
}

const fromEntry =
  (context: Context) =>
  (entry: TranscriptEntry): ReadonlyArray<Timed> => {
    const { window, agent, entries } = context
    if (entry._tag === "AgentTurn") return [said(entry.id, agent, entry.text, entry.at, false)]
    if (entry._tag === "UserTurn") return userTurn(window, entry)
    if (entry._tag === "ToolCall") return toolCall(context, entry)
    if (entry._tag === "Question") {
      const { id, at, question, options } = entry
      const answer = answerTo(entries, id)
      return [{ at, item: { _tag: "Ask", key: id, entry: id, who: agent, at, question, options, answer } }]
    }
    if (entry._tag === "SecretAsked") {
      const { id, at, name, reason, path } = entry
      const stored = isStored(entries, id)
      return [{ at, item: { _tag: "Secret", key: id, entry: id, who: agent, at, name, reason, path, stored } }]
    }
    return []
  }

const fromTranscript = (window: NodeName, transcript: Transcript): ReadonlyArray<Timed> =>
  transcript.agent === null
    ? []
    : transcript.entries.flatMap(fromEntry({ window, agent: transcript.agent, entries: transcript.entries }))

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

const folded = (items: ReadonlyArray<Recorded>, next: Recorded): ReadonlyArray<Recorded> => {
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
