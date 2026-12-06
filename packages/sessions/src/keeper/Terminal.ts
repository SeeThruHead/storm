import { Uuid7 } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"

export const TerminalId = Uuid7.pipe(Schema.brand("TerminalId"))
export type TerminalId = typeof TerminalId.Type

export const Pid = Schema.Int.check(Schema.isGreaterThan(0)).pipe(Schema.brand("Pid"))
export type Pid = typeof Pid.Type

export const ExitCode = Schema.Int.pipe(Schema.brand("ExitCode"))
export type ExitCode = typeof ExitCode.Type

const Dimension = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 10_000 }))

export const Size = Schema.Struct({ cols: Dimension, rows: Dimension })
export type Size = typeof Size.Type

export const Command = Schema.NonEmptyArray(Schema.NonEmptyString)
export type Command = typeof Command.Type

export const TerminalState = Schema.Union([
  Schema.TaggedStruct("Running", {}),
  Schema.TaggedStruct("Exited", { code: ExitCode })
])
export type TerminalState = typeof TerminalState.Type

export const TerminalChunk = Schema.Union([
  Schema.TaggedStruct("Scrollback", { bytes: Schema.Uint8ArrayFromBase64 }),
  Schema.TaggedStruct("Output", { bytes: Schema.Uint8ArrayFromBase64 }),
  Schema.TaggedStruct("Exited", { code: ExitCode })
])
export type TerminalChunk = typeof TerminalChunk.Type

export class TerminalNotFound extends Schema.TaggedError<TerminalNotFound, { readonly brand: unique symbol }>()(
  "TerminalNotFound",
  {
    id: TerminalId
  }
) {
  override get message() {
    return `No terminal ${this.id} is kept on this machine; list the terminals to find the one you meant.`
  }
}

export class TerminalExited extends Schema.TaggedError<TerminalExited, { readonly brand: unique symbol }>()(
  "TerminalExited",
  {
    id: TerminalId,
    code: ExitCode
  }
) {
  override get message() {
    return `Terminal ${this.id} has exited with code ${this.code}; start a new one to type into.`
  }
}

export class TerminalStartFailed extends Schema.TaggedError<TerminalStartFailed, { readonly brand: unique symbol }>()(
  "TerminalStartFailed",
  {
    command: Command,
    reason: Schema.String
  }
) {
  override get message() {
    return `Could not start ${this.command.join(" ")}: ${this.reason}`
  }
}
