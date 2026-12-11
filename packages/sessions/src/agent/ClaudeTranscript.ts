import { EntryId, generateId } from "@storm/kernel/Ids.ts"
import { Data, Duration, Effect, FileSystem, Option, Path, Schedule, Schema, Stream } from "effect"
import type { DateTime } from "effect"
import type { TranscriptEntry } from "../Session.ts"
import type { ClaudeSessionId } from "./ClaudeCode.ts"
import * as Turns from "./Turns.ts"

export type Draft = Data.TaggedEnum<{
  UserTurn: { readonly at: DateTime.Utc; readonly text: string }
  AgentTurn: { readonly at: DateTime.Utc; readonly text: string }
  ToolCall: { readonly at: DateTime.Utc; readonly tool: string; readonly summary: string }
}>

export const Draft = Data.taggedEnum<Draft>()

const TextBlock = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })
const ToolUseBlock = Schema.Struct({ type: Schema.Literal("tool_use"), name: Schema.String, input: Schema.Unknown })
const OtherBlock = Schema.Struct({ type: Schema.String })
const Block = Schema.Union([TextBlock, ToolUseBlock, OtherBlock])

type Block = typeof Block.Type

const lineFields = { timestamp: Schema.DateTimeUtc, isSidechain: Schema.optionalKey(Schema.Boolean) }

const UserLine = Schema.Struct({
  type: Schema.Literal("user"),
  ...lineFields,
  message: Schema.Struct({ content: Schema.Union([Schema.String, Schema.Array(Block)]) })
})

const AssistantLine = Schema.Struct({
  type: Schema.Literal("assistant"),
  ...lineFields,
  message: Schema.Struct({ content: Schema.Array(Block) })
})

const Line = Schema.Union([UserLine, AssistantLine])

type Line = typeof Line.Type

const readLine = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.toCodecJson(Line)))

const writeJson = Schema.encodeUnknownOption(Schema.fromJsonString(Schema.Unknown))

const isText = Schema.is(TextBlock)
const isToolUse = Schema.is(ToolUseBlock)

export const pollEvery = Duration.millis(500)

const spoken = (text: string): boolean => text.trim() !== ""

const userText = (text: string): string =>
  Option.match(Turns.heard(text), { onNone: () => text, onSome: Turns.userText })

const fromUserBlock =
  (at: DateTime.Utc) =>
  (block: Block): ReadonlyArray<Draft> =>
    isText(block) && spoken(block.text) ? [Draft.UserTurn({ at, text: userText(block.text) })] : []

const fromAssistantBlock =
  (at: DateTime.Utc) =>
  (block: Block): ReadonlyArray<Draft> => {
    if (isText(block)) return spoken(block.text) ? [Draft.AgentTurn({ at, text: block.text })] : []

    if (!isToolUse(block)) return []

    const summary = Option.getOrElse(writeJson(block.input), () => "{}")

    return [Draft.ToolCall({ at, tool: Turns.toolName(block.name), summary })]
  }

const fromLine = (line: Line): ReadonlyArray<Draft> => {
  if (line.isSidechain === true) return []

  if (line.type === "assistant") return line.message.content.flatMap(fromAssistantBlock(line.timestamp))

  if (typeof line.message.content !== "string") return line.message.content.flatMap(fromUserBlock(line.timestamp))

  return spoken(line.message.content)
    ? [Draft.UserTurn({ at: line.timestamp, text: userText(line.message.content) })]
    : []
}

export const draftsOf = (line: string): ReadonlyArray<Draft> =>
  Option.match(readLine(line), { onNone: () => [], onSome: fromLine })

export const completeLines = (text: string): ReadonlyArray<string> =>
  text
    .split("\n")
    .slice(0, -1)
    .filter((line) => line.trim() !== "")

export const fileOf = Effect.fn("ClaudeTranscript.fileOf")(function* (home: string, session: ClaudeSessionId) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const projects = path.join(home, ".claude", "projects")
  const folders = yield* fs.readDirectory(projects).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
  const candidates = folders.map((folder) => path.join(projects, folder, `${session}.jsonl`))

  const found = yield* Effect.filter(candidates, (candidate) =>
    fs.exists(candidate).pipe(Effect.orElseSucceed(() => false))
  )

  return Option.fromNullishOr(found[0])
})

export const linesSoFar = Effect.fn("ClaudeTranscript.linesSoFar")(function* (home: string, session: ClaudeSessionId) {
  const fs = yield* FileSystem.FileSystem
  const file = yield* fileOf(home, session)

  return yield* Option.match(file, {
    onNone: () => Effect.succeed<ReadonlyArray<string>>([]),
    onSome: (found) =>
      fs.readFileString(found).pipe(
        Effect.map(completeLines),
        Effect.orElseSucceed(() => [])
      )
  })
})

export const linesOf = (home: string, sessions: ReadonlyArray<ClaudeSessionId>) =>
  Effect.map(
    Effect.forEach(sessions, (session) => linesSoFar(home, session)),
    (files) => files.flat()
  )

export const history = (home: string, sessions: ReadonlyArray<ClaudeSessionId>) =>
  Effect.map(linesOf(home, sessions), (lines) => lines.flatMap(draftsOf))

const entryOf = (draft: Draft) => Effect.map(generateId(EntryId), (id): TranscriptEntry => ({ ...draft, id }))

const newSince = (seen: number, lines: ReadonlyArray<string>): readonly [number, ReadonlyArray<string>] => [
  lines.length,
  lines.slice(seen)
]

const polled = <R>(home: string, sessions: Effect.Effect<ReadonlyArray<ClaudeSessionId>, never, R>) =>
  Stream.fromEffectSchedule(
    Effect.flatMap(sessions, (now) => linesOf(home, now)),
    Schedule.spaced(pollEvery)
  )

const newEachPoll = (seen: number, lines: ReadonlyArray<string>) => [lines.length, [lines.slice(seen)]] as const

const entriesIn = (lines: ReadonlyArray<string>) => Effect.forEach(lines.flatMap(draftsOf), entryOf)

const joined = (so: ReadonlyArray<TranscriptEntry>, next: ReadonlyArray<TranscriptEntry>) => [...so, ...next]

export const soFar = <R>(home: string, sessions: Effect.Effect<ReadonlyArray<ClaudeSessionId>, never, R>) =>
  polled(home, sessions).pipe(
    Stream.mapAccum(() => 0, newEachPoll),
    Stream.mapEffect(entriesIn),
    Stream.scan((): ReadonlyArray<TranscriptEntry> => [], joined),
    Stream.drop(1)
  )

export const follow = <R>(home: string, sessions: Effect.Effect<ReadonlyArray<ClaudeSessionId>, never, R>) =>
  polled(home, sessions).pipe(
    Stream.mapAccum(() => 0, newSince),
    Stream.flatMap((line) => Stream.fromIterable(draftsOf(line))),
    Stream.mapEffect(entryOf)
  )
