import { Effect, Option } from "effect"
import * as Once from "@storm/framework/Once.ts"
import { StartTerminal, TerminalActions } from "./TerminalActions.ts"
import { Terminals } from "./Terminals.ts"

export const defaultReadBytes = 16_384

export const handlers = TerminalActions.toLayer(
  Effect.gen(function* () {
    const terminals = yield* Terminals
    const startedOnce = Once.keyed(StartTerminal)

    return TerminalActions.of({
      StartTerminal: ({ key, ...request }) => startedOnce({ key }, terminals.start(request)),
      ListTerminals: ({ owner }) => terminals.list(Option.fromNullishOr(owner)),
      AttachTerminal: ({ id }) => terminals.attach(id),
      WriteTerminal: ({ id, bytes, order }) =>
        order === undefined ? terminals.write(id, bytes) : terminals.writeInOrder(id, bytes, order),
      ResizeTerminal: ({ id, size }) => terminals.resize(id, size),
      StopTerminal: ({ id }) => terminals.stop(id),
      ReadTerminal: ({ id, maxBytes }) => terminals.read(id, maxBytes ?? defaultReadBytes)
    })
  })
)
