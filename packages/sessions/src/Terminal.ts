import { InputWriter, NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"

export const TerminalSize = Schema.Struct({
  cols: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  rows: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 }))
})

export type TerminalSize = typeof TerminalSize.Type

export const Bytes = Schema.Uint8ArrayFromBase64

export const ExitCode = Schema.Int

export const Running = Schema.TaggedStruct("Running", {})
export const Exited = Schema.TaggedStruct("Exited", { code: ExitCode })

export const TerminalState = Schema.Union([Running, Exited]).pipe(Schema.toTaggedUnion("_tag"))

export type TerminalState = typeof TerminalState.Type

export const Terminal = Schema.Struct({
  id: TerminalId,
  node: NodeName,
  owner: NodeName,
  title: Schema.NonEmptyString,
  cwd: Schema.NonEmptyString,
  command: Schema.Array(Schema.NonEmptyString),
  size: TerminalSize,
  state: TerminalState
})

export type Terminal = typeof Terminal.Type

export const Scrollback = Schema.TaggedStruct("Scrollback", { bytes: Bytes })
export const Output = Schema.TaggedStruct("Output", { bytes: Bytes })

export const TerminalChunk = Schema.Union([Scrollback, Output, Exited]).pipe(Schema.toTaggedUnion("_tag"))

export type TerminalChunk = typeof TerminalChunk.Type

export const Recent = Schema.Struct({ text: Schema.String })

export type Recent = typeof Recent.Type

export class TerminalNotFound extends Schema.TaggedError<TerminalNotFound, { readonly brand: unique symbol }>()(
  "TerminalNotFound",
  { terminal: TerminalId, message: Schema.String }
) {}

export class TerminalExited extends Schema.TaggedError<TerminalExited, { readonly brand: unique symbol }>()(
  "TerminalExited",
  { terminal: TerminalId, code: ExitCode, message: Schema.String }
) {}

export const InputSeq = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("InputSeq"))

export type InputSeq = typeof InputSeq.Type

export const InputOrder = Schema.Struct({ writer: InputWriter, seq: InputSeq })

export type InputOrder = typeof InputOrder.Type

export class InputOutOfOrder extends Schema.TaggedError<InputOutOfOrder, { readonly brand: unique symbol }>()(
  "InputOutOfOrder",
  { terminal: TerminalId, expected: InputSeq, message: Schema.String }
) {}

export class TerminalStartFailed extends Schema.TaggedError<TerminalStartFailed, { readonly brand: unique symbol }>()(
  "TerminalStartFailed",
  { owner: NodeName, message: Schema.String }
) {}

const escape = String.fromCharCode(27)
const bell = String.fromCharCode(7)
const ansi = new RegExp(`${escape}\\[[0-?]*[ -/]*[@-~]|${escape}\\][^${bell}]*${bell}`, "g")

export const stripAnsi = (text: string): string => text.replaceAll(ansi, "")

export const lastBytes = (chunks: ReadonlyArray<Uint8Array>, maxBytes: number): Uint8Array => {
  const whole = new Uint8Array(chunks.flatMap((chunk) => Array.from(chunk)))

  return whole.slice(Math.max(0, whole.length - maxBytes))
}
