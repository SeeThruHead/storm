import type { NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import type { FactUnrecorded } from "@storm/primitives/FactLog.ts"
import { Context } from "effect"
import type { Effect, Option, Stream } from "effect"
import type {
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

export type Restoring = {
  readonly id: TerminalId
  readonly node: NodeName
  readonly note: string
}

export type StartRequest = {
  readonly id?: TerminalId
  readonly owner: NodeName
  readonly command?: ReadonlyArray<string>
  readonly cwd?: string
  readonly size: TerminalSize
  readonly title?: string
  readonly restoring?: Restoring
}

export class Terminals extends Context.Service<
  Terminals,
  {
    readonly start: (request: StartRequest) => Effect.Effect<Terminal, TerminalStartFailed | FactUnrecorded>
    readonly list: (owner: Option.Option<NodeName>) => Effect.Effect<ReadonlyArray<Terminal>>
    readonly attach: (terminal: TerminalId) => Stream.Stream<TerminalChunk, TerminalNotFound>
    readonly write: (terminal: TerminalId, bytes: Uint8Array) => Effect.Effect<void, TerminalNotFound | TerminalExited>
    readonly writeInOrder: (
      terminal: TerminalId,
      bytes: Uint8Array,
      order: InputOrder
    ) => Effect.Effect<void, TerminalNotFound | TerminalExited | InputOutOfOrder>
    readonly resize: (terminal: TerminalId, size: TerminalSize) => Effect.Effect<void, TerminalNotFound>
    readonly stop: (terminal: TerminalId) => Effect.Effect<void, TerminalNotFound | FactUnrecorded>
    readonly read: (terminal: TerminalId, maxBytes: number) => Effect.Effect<Recent, TerminalNotFound>
  }
>()("@storm/sessions/Terminals") {}
