import { MessageSent } from "@storm/graph/Flow.ts"
import { ActionKey, NodeName, SessionId } from "@storm/kernel/Ids.ts"
import type { EntryId } from "@storm/kernel/Ids.ts"
import { TranscriptEntry } from "@storm/sessions/Session.ts"
import { DateTime, Option, Schema } from "effect"

export type MessageSent = typeof MessageSent.Type

export const Outgoing = Schema.Struct({
  key: ActionKey,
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
  readonly closesSend: boolean
  readonly details: Details | null
}

export type Call = { readonly key: string; readonly tool: string; readonly summary: string }

export type Details = { readonly calls: ReadonlyArray<Call>; readonly notes: ReadonlyArray<string> }

export type Tools = { readonly _tag: "Tools"; readonly key: string; readonly calls: ReadonlyArray<Call> }

export type Sending = {
  readonly _tag: "Sending"
  readonly key: ActionKey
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
  readonly expired: boolean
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
export type Line = { readonly key: string; readonly from: string; readonly to: string; readonly text: string }

export type Chatter = {
  readonly _tag: "Chatter"
  readonly key: string
  readonly who: NodeName
  readonly lines: ReadonlyArray<Line>
}

export type Picture = {
  readonly _tag: "Picture"
  readonly key: string
  readonly who: NodeName
  readonly at: DateTime.Utc
  readonly caption: string
  readonly src: string
}

export type ChatItem = Said | Tools | Chatter | Ask | Secret | Picture | Sending

type Recorded = Exclude<ChatItem, Sending>

type Timed = { readonly at: DateTime.Utc; readonly item: Recorded }

export const Transcript = Schema.Struct({
  agent: Schema.NullOr(NodeName),
  session: Schema.NullOr(SessionId),
  entries: Schema.Array(TranscriptEntry)
})
export type Transcript = typeof Transcript.Type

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

const tellPrefix = "tell_"

const askTools: ReadonlyArray<string> = ["ask", "ask_secret"]

const againMark = " (again)"

const tellTool = (window: NodeName): string => `${tellPrefix}${window.replaceAll("-", "_")}`

const recipient = (tool: string): string => tool.slice(tellPrefix.length).replaceAll("_", "-")

type Extra = { readonly closesSend?: boolean; readonly details?: Details }

const said = (key: string, who: NodeName, text: string, at: DateTime.Utc, mine: boolean, extra: Extra = {}): Timed => ({
  at,
  item: {
    _tag: "Said",
    key,
    who,
    text,
    at,
    mine,
    closesSend: extra.closesSend ?? false,
    details: extra.details ?? null
  }
})

const fromMessage =
  (window: NodeName) =>
  (message: MessageSent): Timed =>
    message.sender?._tag === "Node"
      ? said(messageKey(message), message.sender.node, message.text, message.at, false)
      : said(messageKey(message), message.from, message.text, message.at, message.from === window)

type ToolEntry = Extract<TranscriptEntry, { readonly _tag: "ToolCall" }>

const callOf = (entry: ToolEntry): Call => ({ key: entry.id, tool: entry.tool, summary: entry.summary })

const tools = (entry: ToolEntry): Timed => ({
  at: entry.at,
  item: { _tag: "Tools", key: entry.id, calls: [callOf(entry)] }
})

type Context = {
  readonly window: NodeName
  readonly agent: NodeName
  readonly entries: ReadonlyArray<TranscriptEntry>
  readonly loggedSince: DateTime.Utc | null
}

const isLogged = ({ loggedSince }: Context, at: DateTime.Utc): boolean =>
  loggedSince !== null && DateTime.isGreaterThanOrEqualTo(at, loggedSince)

const answerTo = (entries: ReadonlyArray<TranscriptEntry>, question: EntryId): string | null =>
  entries.flatMap((entry) => (entry._tag === "Answered" && entry.question === question ? [entry.answer] : [])).at(0) ??
  null

const isExpired = (entries: ReadonlyArray<TranscriptEntry>, ask: EntryId): boolean =>
  entries.some((entry) => entry._tag === "AskExpired" && entry.ask === ask)

const isStored = (entries: ReadonlyArray<TranscriptEntry>, request: EntryId): boolean =>
  entries.some((entry) => entry._tag === "SecretStored" && entry.request === request)

const chatter = (who: NodeName, key: string, at: DateTime.Utc, from: string, to: string, text: string): Timed => ({
  at,
  item: { _tag: "Chatter", key, who, lines: [{ key, from, to, text }] }
})

const letterHead = /^([a-z0-9][a-z0-9-]*(?: \(again\))?)(?: \(typed by ([a-z0-9][a-z0-9-]*)\))?: /

const readNode = Schema.decodeUnknownOption(NodeName)

type Heard = { readonly from: string; readonly by: Option.Option<NodeName>; readonly rest: string }

const sender = (text: string): Heard | null => {
  const head = letterHead.exec(text)
  const from = head?.[1]
  if (head === null || from === undefined) return null

  return { from, by: readNode(head[2]), rest: text.slice(head[0].length) }
}

type UserEntry = Extract<TranscriptEntry, { readonly _tag: "UserTurn" }>

const fromWindow = (window: NodeName, entry: UserEntry, heard: Heard): Timed =>
  Option.match(heard.by, {
    onNone: () => said(entry.id, window, heard.rest, entry.at, true),
    onSome: (typist) => said(entry.id, typist, heard.rest, entry.at, false)
  })

const userTurn = (context: Context, entry: UserEntry) => {
  const { window, agent } = context
  const heard = sender(entry.text)
  if (heard === null || heard.from.endsWith(againMark)) return []
  if (heard.from !== window) return [chatter(agent, entry.id, entry.at, heard.from, agent, heard.rest)]
  if (isLogged(context, entry.at)) return []
  return [fromWindow(window, entry, heard)]
}

const toolCall = ({ window, agent }: Context, entry: Extract<TranscriptEntry, { readonly _tag: "ToolCall" }>) => {
  if (askTools.includes(entry.tool)) return []
  if (!entry.tool.startsWith(tellPrefix)) return [tools(entry)]
  return Option.match(decodeTold(entry.summary), {
    onNone: () => [tools(entry)],
    onSome: (told) =>
      entry.tool === tellTool(window)
        ? [
            said(`${entry.id}-told`, agent, told.text, entry.at, false, {
              details: { calls: [callOf(entry)], notes: [] }
            })
          ]
        : [chatter(agent, entry.id, entry.at, agent, recipient(entry.tool), told.text)]
  })
}

const isTellWindow = (window: NodeName, entry: TranscriptEntry | undefined): boolean =>
  entry?._tag === "ToolCall" && entry.tool === tellTool(window)

const shanesTags: ReadonlyArray<TranscriptEntry["_tag"]> = ["UserTurn", "Answered", "SecretStored"]

const endsTurn = (entry: TranscriptEntry | undefined): boolean => entry === undefined || shanesTags.includes(entry._tag)

const isSendClosing = ({ window, entries }: Context, index: number): boolean =>
  isTellWindow(window, entries[index - 1]) && endsTurn(entries[index + 1])

const fromEntry =
  (context: Context) =>
  (entry: TranscriptEntry, index: number): ReadonlyArray<Timed> => {
    const { agent, entries } = context
    if (entry._tag === "AgentTurn") {
      const closesSend = isSendClosing(context, index)
      return [said(entry.id, agent, entry.text, entry.at, false, { closesSend })]
    }
    if (entry._tag === "UserTurn") return userTurn(context, entry)
    if (entry._tag === "ToolCall") return toolCall(context, entry)
    if (entry._tag === "Question") {
      const { id, at, question, options } = entry
      const answer = answerTo(entries, id)
      const expired = isExpired(entries, id)
      return [{ at, item: { _tag: "Ask", key: id, entry: id, who: agent, at, question, options, answer, expired } }]
    }
    if (entry._tag === "Image") {
      const { id, at, caption, src } = entry
      return [{ at, item: { _tag: "Picture", key: id, who: agent, at, caption, src } }]
    }
    if (entry._tag === "SecretAsked") {
      const { id, at, name, reason, path } = entry
      const stored = isStored(entries, id)
      return [{ at, item: { _tag: "Secret", key: id, entry: id, who: agent, at, name, reason, path, stored } }]
    }
    return []
  }

const fromTranscript = (
  window: NodeName,
  transcript: Transcript,
  loggedSince: DateTime.Utc | null
): ReadonlyArray<Timed> =>
  transcript.agent === null
    ? []
    : transcript.entries.flatMap(
        fromEntry({ window, agent: transcript.agent, entries: transcript.entries, loggedSince })
      )

const oldest = (messages: ReadonlyArray<MessageSent>): DateTime.Utc | null =>
  messages.reduce<DateTime.Utc | null>(
    (first, message) => (first === null || DateTime.isLessThan(message.at, first) ? message.at : first),
    null
  )

const sentTells = (transcript: Transcript): ReadonlyArray<ToolEntry & { readonly message: string }> =>
  transcript.entries.flatMap((entry) =>
    entry._tag === "ToolCall" && entry.message !== undefined ? [{ ...entry, message: entry.message }] : []
  )

const sentIds = (transcript: Transcript): ReadonlyArray<string> => sentTells(transcript).map((entry) => entry.message)

const unpaired = (transcript: Transcript) => {
  const paired = sentTells(transcript).map((entry) => `${entry.id}-told`)
  return (timed: Timed): boolean => !paired.includes(timed.item.key)
}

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

const narrates = (last: Said, next: Said): boolean => {
  if (last.details === null || last.mine) return false
  return next.closesSend && next.who === last.who
}

const narrated = (last: Said, next: Said): Said =>
  last.details === null ? last : { ...last, details: { ...last.details, notes: [...last.details.notes, next.text] } }

const joined = (last: Recorded, next: Recorded): Recorded | null => {
  if (last._tag === "Tools" && next._tag === "Tools") return { ...last, calls: [...last.calls, ...next.calls] }
  if (last._tag === "Chatter" && next._tag === "Chatter") return { ...last, lines: [...last.lines, ...next.lines] }
  if (last._tag === "Said" && next._tag === "Said" && narrates(last, next)) return narrated(last, next)
  return null
}

const folded = (items: ReadonlyArray<Recorded>, next: Recorded): ReadonlyArray<Recorded> => {
  const last = items.at(-1)
  const both = last === undefined ? null : joined(last, next)
  return both === null ? [...items, next] : [...items.slice(0, -1), both]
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
  const sent = sentIds(transcript)
  const touching = messages
    .filter(touches(window, transcript.agent))
    .filter((message) => message.id === undefined || !sent.includes(message.id))
  const mine = touching.filter((message) => message.from === window)
  const recorded = fromTranscript(window, transcript, oldest(mine))
  const theirs = touching
    .filter((message) => message.from !== window)
    .map(fromMessage(window))
    .toSorted(byTime)
    .reduce(uncovered(voices(recorded.filter(unpaired(transcript)))), { seen: [], kept: [] }).kept

  return [
    ...[...mine.map(fromMessage(window)), ...recorded, ...theirs]
      .toSorted(byTime)
      .map((timed) => timed.item)
      .reduce(folded, []),
    ...outbox.map(sending)
  ]
}

export const isMessageSent = (flow: { readonly _tag: string }): flow is MessageSent => flow._tag === "MessageSent"
