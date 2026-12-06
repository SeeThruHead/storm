import * as Action from "@storm/framework/Action.ts"
import { ActionKey, NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { KeyReused } from "@storm/framework/KeyReused.ts"
import { FactUnrecorded } from "@storm/primitives/FactLog.ts"
import { Schema } from "effect"
import {
  Bytes,
  InputOrder,
  InputOutOfOrder,
  Recent,
  Terminal,
  TerminalChunk,
  TerminalExited,
  TerminalNotFound,
  TerminalSize,
  TerminalStartFailed
} from "./Terminal.ts"

const one = Schema.Struct({ id: TerminalId })

export const StartTerminal = Action.command("StartTerminal", {
  description:
    "Start a terminal owned by an agent or window: a command (a shell when none is given) in a folder, at a size. Sent with a key, it is done at most once: the same key again answers with the first result.",
  payload: Schema.Struct({
    owner: NodeName,
    command: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
    cwd: Schema.optionalKey(Schema.NonEmptyString),
    size: TerminalSize,
    title: Schema.optionalKey(Schema.NonEmptyString),
    id: Schema.optionalKey(TerminalId),
    key: Schema.optionalKey(ActionKey)
  }),
  success: Terminal,
  error: Schema.Union([TerminalStartFailed, FactUnrecorded, KeyReused])
})

export const ListTerminals = Action.query("ListTerminals", {
  description: "Every terminal, or one owner's, with its command, folder, size and whether it is still running.",
  payload: Schema.Struct({ owner: Schema.optionalKey(NodeName) }),
  success: Schema.Array(Terminal),
  error: Schema.Never
})

export const AttachTerminal = Action.stream("AttachTerminal", {
  description:
    "Attach to a terminal: its scrollback first, then every byte it writes, ending only when the program exits. Closing the stream detaches; the program keeps running.",
  payload: one,
  success: TerminalChunk,
  error: TerminalNotFound
})

export const WriteTerminal = Action.command("WriteTerminal", {
  description:
    "Type into a terminal. A browser numbers its chunks with order: a chunk already applied is answered as done, and one past the next expected is refused with the number expected.",
  payload: Schema.Struct({ id: TerminalId, bytes: Bytes, order: Schema.optionalKey(InputOrder) }),
  success: Schema.Void,
  error: Schema.Union([TerminalNotFound, TerminalExited, InputOutOfOrder])
})

export const ResizeTerminal = Action.command("ResizeTerminal", {
  description: "Resize a terminal.",
  payload: Schema.Struct({ id: TerminalId, size: TerminalSize }),
  success: Schema.Void,
  error: TerminalNotFound
})

export const StopTerminal = Action.command("StopTerminal", {
  description: "Stop the program in a terminal.",
  payload: one,
  success: Schema.Void,
  error: Schema.Union([TerminalNotFound, FactUnrecorded])
})

export const ReadTerminal = Action.query("ReadTerminal", {
  description: "A terminal's recent output as plain text with colours and cursor codes removed, for an agent to read.",
  payload: Schema.Struct({ id: TerminalId, maxBytes: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))) }),
  success: Recent,
  error: TerminalNotFound
})

export const TerminalActions = Action.group(
  StartTerminal,
  ListTerminals,
  AttachTerminal,
  WriteTerminal,
  ResizeTerminal,
  StopTerminal,
  ReadTerminal
)
