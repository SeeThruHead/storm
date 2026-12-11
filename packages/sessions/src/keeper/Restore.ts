import { Schema } from "effect"
import { Terminal } from "../Terminal.ts"

export const RecordState = Schema.Union([
  Schema.TaggedStruct("Running", {}),
  Schema.TaggedStruct("Exited", { code: Schema.Int }),
  Schema.TaggedStruct("Stopped", {})
]).pipe(Schema.toTaggedUnion("_tag"))

export type RecordState = typeof RecordState.Type

export const KeptRecord = Schema.Struct({
  terminal: Terminal,
  state: RecordState,
  lastActive: Schema.Int,
  folder: Schema.optional(Schema.NonEmptyString)
})

export type KeptRecord = typeof KeptRecord.Type

export const RecordFile = Schema.fromJsonString(KeptRecord)

export type Restore = {
  readonly record: KeptRecord
  readonly command: ReadonlyArray<string>
  readonly cwd: string
  readonly note: string
}

type Program = "claude" | "codex" | "other"

export const restoredNote = "[restored after a restart]"

export const freshNote = "[restored after a restart: started a new session, another terminal resumed the last one]"

const programOf = (command: ReadonlyArray<string>): Program => {
  const name = (command[0] ?? "").split("/").at(-1)

  if (name === "claude") return "claude"

  if (name === "codex") return "codex"

  return "other"
}

const resumed = (program: Program, command: ReadonlyArray<string>): ReadonlyArray<string> => {
  if (program === "claude") return command.includes("--continue") ? command : [...command, "--continue"]

  if (program === "codex") return [command[0] ?? "codex", "resume", "--last"]

  return command
}

const groupOf = (record: KeptRecord) => `${programOf(record.terminal.command)}\u0000${record.terminal.cwd}`

const folderOf = (record: KeptRecord) => record.folder ?? record.terminal.cwd

const mostRecentFirst = (left: KeptRecord, right: KeptRecord) => right.lastActive - left.lastActive

const isLatestOfGroup = (record: KeptRecord, running: ReadonlyArray<KeptRecord>) =>
  running
    .filter((other) => groupOf(other) === groupOf(record))
    .toSorted(mostRecentFirst)
    .at(0)?.terminal.id === record.terminal.id

const restoreOf =
  (running: ReadonlyArray<KeptRecord>) =>
  (record: KeptRecord): Restore => {
    const program = programOf(record.terminal.command)

    if (program === "other")
      return { record, cwd: folderOf(record), command: record.terminal.command, note: restoredNote }

    if (isLatestOfGroup(record, running)) {
      return { record, cwd: folderOf(record), command: resumed(program, record.terminal.command), note: restoredNote }
    }

    return { record, cwd: folderOf(record), command: record.terminal.command, note: freshNote }
  }

export const plan = (records: ReadonlyArray<KeptRecord>): ReadonlyArray<Restore> => {
  const running = records.filter((record) => RecordState.isAnyOf(["Running"])(record.state))

  return running.map(restoreOf(running))
}
