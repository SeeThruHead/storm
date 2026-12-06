import * as Action from "@storm/framework/Action.ts"
import { type NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Schema } from "effect"
import { Recent, Terminal, TerminalExited, TerminalNotFound, TerminalStartFailed } from "../Terminal.ts"
import { Terminals } from "../Terminals.ts"

export const OutletName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_]*$/)).pipe(Schema.brand("OutletName"))
export type OutletName = typeof OutletName.Type

export class OutletRefused extends Schema.TaggedError<OutletRefused, { readonly brand: unique symbol }>()(
  "OutletRefused",
  { outlet: OutletName, reason: Schema.String }
) {}

export type Outlet = {
  readonly name: OutletName
  readonly description: string
  readonly send: (text: string) => Effect.Effect<void, OutletRefused>
}

const Letter = Schema.Struct({ text: Schema.NonEmptyString })

const agentTerminalSize = { cols: 120, rows: 40 }

export const StartTerminal = Action.command("start_terminal", {
  description:
    "Start a terminal of your own running a command (a shell when none is given) in a folder. Returns its id.",
  payload: Schema.Struct({
    command: Schema.optionalKey(Schema.Array(Schema.NonEmptyString)),
    cwd: Schema.optionalKey(Schema.NonEmptyString),
    title: Schema.optionalKey(Schema.NonEmptyString)
  }),
  success: Terminal,
  error: TerminalStartFailed
})

export const WriteTerminal = Action.command("write_terminal", {
  description: "Type text into one of your terminals. End a command with a newline to run it.",
  payload: Schema.Struct({ id: TerminalId, text: Schema.NonEmptyString }),
  success: Schema.Void,
  error: Schema.Union([TerminalNotFound, TerminalExited])
})

export const ReadTerminal = Action.query("read_terminal", {
  description: "The recent output of one of your terminals as plain text.",
  payload: Schema.Struct({ id: TerminalId, maxBytes: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))) }),
  success: Recent,
  error: TerminalNotFound
})

export const StopTerminal = Action.command("stop_terminal", {
  description: "Stop the program in one of your terminals and close it.",
  payload: Schema.Struct({ id: TerminalId }),
  success: Schema.Void,
  error: TerminalNotFound
})

export const TerminalTools = Action.group(StartTerminal, WriteTerminal, ReadTerminal, StopTerminal)

const defaultReadBytes = 16_384

const notYours = (terminal: TerminalId) =>
  new TerminalNotFound({ terminal, message: `${terminal} is not one of your terminals` })

const terminalHandlers = (agent: NodeName) =>
  TerminalTools.toLayer(
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const encoder = new TextEncoder()

      const owned = (terminal: TerminalId) =>
        terminals
          .list(Option.some(agent))
          .pipe(
            Effect.flatMap((mine) =>
              mine.some((one) => one.id === terminal) ? Effect.void : Effect.fail(notYours(terminal))
            )
          )

      return TerminalTools.of({
        start_terminal: (request) => terminals.start({ ...request, owner: agent, size: agentTerminalSize }),
        write_terminal: ({ id, text }) => owned(id).pipe(Effect.andThen(terminals.write(id, encoder.encode(text)))),
        read_terminal: ({ id, maxBytes }) =>
          owned(id).pipe(Effect.andThen(terminals.read(id, maxBytes ?? defaultReadBytes))),
        stop_terminal: ({ id }) => owned(id).pipe(Effect.andThen(terminals.stop(id)))
      })
    })
  )

const outletAction = (outlet: Outlet) =>
  Action.command(outlet.name, {
    description: outlet.description,
    payload: Letter,
    success: Schema.Void,
    error: OutletRefused
  })

export const agentTools = (agent: NodeName, outlets: ReadonlyArray<Outlet>) => {
  const outletGroup = Action.group(...outlets.map(outletAction))
  const group = outletGroup.merge(TerminalTools)
  const outletHandlers = outletGroup.toLayer(
    Object.fromEntries(outlets.map((outlet) => [outlet.name, ({ text }: typeof Letter.Type) => outlet.send(text)]))
  )

  return {
    toolkit: Action.tools(group),
    handlers: Action.toolHandlers(group).pipe(Layer.provide(Layer.merge(outletHandlers, terminalHandlers(agent))))
  }
}

export const handledTools = (agent: NodeName, outlets: ReadonlyArray<Outlet>) => {
  const tools = agentTools(agent, outlets)

  return Effect.provide(tools.toolkit, tools.handlers)
}
