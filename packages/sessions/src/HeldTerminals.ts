import * as Local from "@storm/framework/Local.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Stream } from "effect"
import { TerminalStartFailed } from "./Terminal.ts"
import { TerminalActions } from "./TerminalActions.ts"
import { type StartRequest, Terminals } from "./Terminals.ts"

const unreachable = (owner: NodeName) =>
  new TerminalStartFailed({ owner, message: "The terminal holder is not answering; try again in a moment." })

const ownerOnly = (owner: Option.Option<NodeName>) =>
  Option.match(owner, { onNone: () => ({}), onSome: (one) => ({ owner: one }) })

export const layer = (socket: string): Layer.Layer<Terminals> =>
  Layer.effect(
    Terminals,
    Effect.gen(function* () {
      const holder = yield* Local.client(TerminalActions, socket)

      return Terminals.of({
        start: (request: StartRequest) =>
          holder
            .StartTerminal(request)
            .pipe(Effect.catchTag("RpcClientError", () => Effect.fail(unreachable(request.owner)))),
        list: (owner) => holder.ListTerminals(ownerOnly(owner)).pipe(Effect.orDie),
        attach: (terminal) =>
          holder.AttachTerminal({ id: terminal }).pipe(Stream.catchTag("RpcClientError", Stream.die)),
        write: (terminal, bytes) =>
          holder.WriteTerminal({ id: terminal, bytes }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
        resize: (terminal, size) =>
          holder.ResizeTerminal({ id: terminal, size }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
        stop: (terminal) => holder.StopTerminal({ id: terminal }).pipe(Effect.catchTag("RpcClientError", Effect.die)),
        read: (terminal, maxBytes) =>
          holder.ReadTerminal({ id: terminal, maxBytes }).pipe(Effect.catchTag("RpcClientError", Effect.die))
      })
    })
  ).pipe(Layer.orDie)
