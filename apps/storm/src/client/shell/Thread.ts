import { MessageSent } from "@storm/graph/Flow.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { ActionKey, NodeName, SessionId } from "@storm/kernel/Ids.ts"
import type { EntryId } from "@storm/kernel/Ids.ts"
import { TranscriptEntry } from "@storm/sessions/Session.ts"
import type { ToolCall, UserTurn } from "@storm/sessions/Session.ts"
import { Data, DateTime, Option, Schema } from "effect"

export type { MessageSent }

export const Outgoing = Schema.Struct({
  key: ActionKey,
  text: Schema.NonEmptyString,
  failed: Schema.NullOr(Schema.String)
})
export type Outgoing = typeof Outgoing.Type

export type Call = { readonly key: string; readonly tool: string; readonly summary: string }

export type Details = { readonly calls: ReadonlyArray<Call>; readonly notes: ReadonlyArray<string> }

export type Line = { readonly key: string; readonly from: string; readonly to: string; readonly text: string }

export type ChatItem = Data.TaggedEnum<{
  Said: {
    readonly key: string
    readonly who: NodeName
    readonly text: string
    readonly at: DateTime.Utc
    readonly mine: boolean
    readonly closesSend: boolean
    readonly details: Details | null
  }
  Tools: { readonly key: string; readonly calls: ReadonlyArray<Call> }
  Sending: { readonly key: ActionKey; readonly text: string; readonly failed: string | null }
  Ask: {
    readonly key: string
    readonly entry: EntryId
    readonly who: NodeName
    readonly at: DateTime.Utc
    readonly question: string
    readonly options: ReadonlyArray<string>
    readonly answer: string | null
    readonly expired: boolean
  }
  Secret: {
    readonly key: string
    readonly entry: EntryId
    readonly who: NodeName
    readonly at: DateTime.Utc
    readonly name: string
    readonly reason: string
    readonly path: string
    readonly stored: boolean
  }
  Chatter: { readonly key: string; readonly who: NodeName; readonly lines: ReadonlyArray<Line> }
  Picture: {
    readonly key: string
    readonly who: NodeName
    readonly at: DateTime.Utc
    readonly caption: string
    readonly src: string
  }
}>
export const ChatItem = Data.taggedEnum<ChatItem>()

export type Said = Data.TaggedEnum.Value<ChatItem, "Said">
export type Tools = Data.TaggedEnum.Value<ChatItem, "Tools">
export type Sending = Data.TaggedEnum.Value<ChatItem, "Sending">
export type Ask = Data.TaggedEnum.Value<ChatItem, "Ask">
export type Secret = Data.TaggedEnum.Value<ChatItem, "Secret">
export type Chatter = Data.TaggedEnum.Value<ChatItem, "Chatter">
export type Picture = Data.TaggedEnum.Value<ChatItem, "Picture">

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

type Saying = {
  readonly key: string
  readonly who: NodeName
  readonly text: string
  readonly at: DateTime.Utc
  readonly mine: boolean
  readonly closesSend?: boolean
  readonly details?: Details
}

const said = ({ closesSend = false, details, ...saying }: Saying): Timed => ({
  at: saying.at,
  item: ChatItem.Said({ ...saying, closesSend, details: details ?? null })
})

const typedFor = Actor.isAnyOf(["Node"])

const fromMessage =
  (window: NodeName) =>
  (message: MessageSent): Timed => {
    const shared = { key: messageKey(message), text: message.text, at: message.at }
    return message.sender !== undefined && typedFor(message.sender)
      ? said({ ...shared, who: message.sender.node, mine: false })
      : said({ ...shared, who: message.from, mine: message.from === window })
  }

type ToolEntry = typeof ToolCall.Type

const callOf = (entry: ToolEntry): Call => ({ key: entry.id, tool: entry.tool, summary: entry.summary })

const tools = (entry: ToolEntry): Timed => ({
  at: entry.at,
  item: ChatItem.Tools({ key: entry.id, calls: [callOf(entry)] })
})

type Context = {
  readonly window: NodeName
  readonly agent: NodeName
  readonly entries: ReadonlyArray<TranscriptEntry>
  readonly loggedSince: DateTime.Utc | null
}

const isLogged = ({ loggedSince }: Context, at: DateTime.Utc): boolean =>
  loggedSince !== null && DateTime.isGreaterThanOrEqualTo(at, loggedSince)

const isAnswered = TranscriptEntry.isAnyOf(["Answered"])

const isAskExpired = TranscriptEntry.isAnyOf(["AskExpired"])

const isSecretStored = TranscriptEntry.isAnyOf(["SecretStored"])

const isToolCall = TranscriptEntry.isAnyOf(["ToolCall"])

const answerTo = (entries: ReadonlyArray<TranscriptEntry>, question: EntryId): string | null =>
  entries.filter(isAnswered).find((entry) => entry.question === question)?.answer ?? null

const isExpired = (entries: ReadonlyArray<TranscriptEntry>, ask: EntryId): boolean =>
  entries.filter(isAskExpired).some((entry) => entry.ask === ask)

const isStored = (entries: ReadonlyArray<TranscriptEntry>, request: EntryId): boolean =>
  entries.filter(isSecretStored).some((entry) => entry.request === request)

type Chat = {
  readonly who: NodeName
  readonly key: string
  readonly at: DateTime.Utc
  readonly line: Omit<Line, "key">
}

const chatter = ({ who, key, at, line }: Chat): Timed => ({
  at,
  item: ChatItem.Chatter({ key, who, lines: [{ key, ...line }] })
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

type UserEntry = typeof UserTurn.Type

const fromWindow = (window: NodeName, entry: UserEntry, heard: Heard): Timed => {
  const shared = { key: entry.id, text: heard.rest, at: entry.at }
  return Option.match(heard.by, {
    onNone: () => said({ ...shared, who: window, mine: true }),
    onSome: (typist) => said({ ...shared, who: typist, mine: false })
  })
}

const userTurn = (context: Context, entry: UserEntry): ReadonlyArray<Timed> => {
  const { window, agent } = context
  const heard = sender(entry.text)
  if (heard === null || heard.from.endsWith(againMark)) return []
  if (heard.from !== window) {
    return [
      chatter({ who: agent, key: entry.id, at: entry.at, line: { from: heard.from, to: agent, text: heard.rest } })
    ]
  }
  if (isLogged(context, entry.at)) return []
  return [fromWindow(window, entry, heard)]
}

const told = ({ window, agent }: Context, entry: ToolEntry, text: string): Timed =>
  entry.tool === tellTool(window)
    ? said({
        key: `${entry.id}-told`,
        who: agent,
        text,
        at: entry.at,
        mine: false,
        details: { calls: [callOf(entry)], notes: [] }
      })
    : chatter({ who: agent, key: entry.id, at: entry.at, line: { from: agent, to: recipient(entry.tool), text } })

const toolCall = (context: Context, entry: ToolEntry): ReadonlyArray<Timed> => {
  if (askTools.includes(entry.tool)) return []
  if (!entry.tool.startsWith(tellPrefix)) return [tools(entry)]
  return Option.match(decodeTold(entry.summary), {
    onNone: () => [tools(entry)],
    onSome: ({ text }) => [told(context, entry, text)]
  })
}

const isTellWindow = (window: NodeName, entry: TranscriptEntry | undefined): boolean =>
  entry !== undefined && isToolCall(entry) && entry.tool === tellTool(window)

const isShanes = TranscriptEntry.isAnyOf(["UserTurn", "Answered", "SecretStored"])

const endsTurn = (entry: TranscriptEntry | undefined): boolean => entry === undefined || isShanes(entry)

const isSendClosing = ({ window, entries }: Context, index: number): boolean =>
  isTellWindow(window, entries[index - 1]) && endsTurn(entries[index + 1])

const fromEntry =
  (context: Context) =>
  (entry: TranscriptEntry, index: number): ReadonlyArray<Timed> => {
    const { agent, entries } = context
    return TranscriptEntry.match(entry, {
      AgentTurn: ({ id, text, at }) => [
        said({ key: id, who: agent, text, at, mine: false, closesSend: isSendClosing(context, index) })
      ],
      UserTurn: (turn) => userTurn(context, turn),
      ToolCall: (call) => toolCall(context, call),
      Question: ({ id, at, question, options }) => [
        {
          at,
          item: ChatItem.Ask({
            key: id,
            entry: id,
            who: agent,
            at,
            question,
            options,
            answer: answerTo(entries, id),
            expired: isExpired(entries, id)
          })
        }
      ],
      Image: ({ id, at, caption, src }) => [{ at, item: ChatItem.Picture({ key: id, who: agent, at, caption, src }) }],
      SecretAsked: ({ id, at, name, reason, path }) => [
        {
          at,
          item: ChatItem.Secret({
            key: id,
            entry: id,
            who: agent,
            at,
            name,
            reason,
            path,
            stored: isStored(entries, id)
          })
        }
      ],
      Answered: () => [],
      SecretStored: () => [],
      AskExpired: () => []
    })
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
  transcript.entries
    .filter(isToolCall)
    .flatMap((entry) => (entry.message === undefined ? [] : [{ ...entry, message: entry.message }]))

const sentIds = (transcript: Transcript): ReadonlyArray<string> => sentTells(transcript).map((entry) => entry.message)

const unpaired = (transcript: Transcript) => {
  const paired = sentTells(transcript).map((entry) => `${entry.id}-told`)
  return (timed: Timed): boolean => !paired.includes(timed.item.key)
}

const voice = (item: Said): string => `${item.mine ? "" : item.who}\u0000${item.text}`

const isSaid = ChatItem.$is("Said")

const isTools = ChatItem.$is("Tools")

const isChatter = ChatItem.$is("Chatter")

const voices = (timed: ReadonlyArray<Timed>): ReadonlyArray<string> =>
  timed.flatMap(({ item }) => (isSaid(item) ? [voice(item)] : []))

const countOf = (all: ReadonlyArray<string>, one: string): number => all.filter((each) => each === one).length

const byTime = (left: Timed, right: Timed): number => DateTime.Order(left.at, right.at)

type Uncovered = { readonly seen: ReadonlyArray<string>; readonly kept: ReadonlyArray<Timed> }

const uncovered =
  (covered: ReadonlyArray<string>) =>
  (so: Uncovered, next: Timed): Uncovered => {
    if (!isSaid(next.item)) return so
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

const joinedSaid = (last: Said, next: Recorded): Recorded | null =>
  isSaid(next) && narrates(last, next) ? narrated(last, next) : null

const joined = (last: Recorded, next: Recorded): Recorded | null => {
  if (isTools(last) && isTools(next)) return { ...last, calls: [...last.calls, ...next.calls] }
  if (isChatter(last) && isChatter(next)) return { ...last, lines: [...last.lines, ...next.lines] }
  if (isSaid(last)) return joinedSaid(last, next)
  return null
}

const folded = (items: ReadonlyArray<Recorded>, next: Recorded): ReadonlyArray<Recorded> => {
  const last = items.at(-1)
  const both = last === undefined ? null : joined(last, next)
  return both === null ? [...items, next] : [...items.slice(0, -1), both]
}

const sending = (outgoing: Outgoing): Sending => ChatItem.Sending(outgoing)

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
