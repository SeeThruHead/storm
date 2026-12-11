import { FactUnrecorded } from "@storm/primitives/FactLog.ts"
import * as Action from "@storm/framework/Action.ts"
import { type MessageId, type NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Option, Schema } from "effect"
import { Recent, Terminal, TerminalExited, TerminalNotFound, TerminalStartFailed } from "../Terminal.ts"
import { Terminals } from "../Terminals.ts"
import { SecretName } from "./Asks.ts"
import { Human } from "./Human.ts"
import { NotRecorded, RecordedKind, decision } from "./Records.ts"
import type { Recorder } from "./Records.ts"

export const OutletName = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9_]*$/)).pipe(Schema.brand("OutletName"))

export type OutletName = typeof OutletName.Type

export class OutletRefused extends Schema.TaggedError<OutletRefused, { readonly brand: unique symbol }>()(
  "OutletRefused",
  { outlet: OutletName, reason: Schema.String }
) {}

export type Outlet = {
  readonly name: OutletName
  readonly description: string
  readonly send: (text: string) => Effect.Effect<MessageId, OutletRefused>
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
  error: Schema.Union([TerminalStartFailed, FactUnrecorded])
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
  error: Schema.Union([TerminalNotFound, FactUnrecorded])
})

export const TerminalTools = Action.group(StartTerminal, WriteTerminal, ReadTerminal, StopTerminal)

export const Ask = Action.command("ask", {
  description:
    "Ask Shane a question and wait for his answer. Give options when the answer is one of a few choices. Returns his answer.",
  payload: Schema.Struct({
    question: Schema.NonEmptyString,
    options: Schema.optionalKey(Schema.Array(Schema.NonEmptyString))
  }),
  success: Schema.String,
  error: Schema.Never
})

export const AskSecret = Action.command("ask_secret", {
  description:
    "Ask Shane for a secret (a token or password) and wait until he stores it. The value never passes through you or the transcript; returns the path of the file that holds it, which you read when you need it.",
  payload: Schema.Struct({ name: SecretName, reason: Schema.NonEmptyString }),
  success: Schema.String,
  error: Schema.Never
})

export const AskTools = Action.group(Ask, AskSecret)

const askHandlers = (agent: NodeName) =>
  AskTools.toLayer(
    Effect.map(Effect.service(Human), (human) =>
      AskTools.of({
        ask: ({ question, options }) => human.ask(agent, question, options ?? []),
        ask_secret: ({ name, reason }) => human.askSecret(agent, name, reason)
      })
    )
  )

export const RecordDecision = Action.command("record_decision", {
  description:
    "Record a design or technical decision you made, as you make it: what you chose, why, and the alternatives you considered. It goes to Shane's Timeline, not to any agent, so he can review your work by its decisions.",
  payload: Schema.Struct({
    what: Schema.NonEmptyString,
    why: Schema.NonEmptyString,
    alternatives: Schema.optionalKey(Schema.Array(Schema.NonEmptyString))
  }),
  success: Schema.Void,
  error: NotRecorded
})

export const RecordEvent = Action.command("record_event", {
  description:
    "Record an event of a kind your graph declares for you (its taxonomy), such as a risk. It goes to Shane's Timeline, not to any agent.",
  payload: Schema.Struct({ kind: RecordedKind, text: Schema.NonEmptyString }),
  success: Schema.Void,
  error: NotRecorded
})

export const RecordTools = Action.group(RecordDecision, RecordEvent)

const recordHandlers = (record: Recorder) =>
  RecordTools.toLayer(
    Effect.succeed(
      RecordTools.of({
        record_decision: ({ what, why, alternatives }) =>
          record({
            kind: decision,
            text: what,
            why,
            ...(alternatives === undefined ? {} : { alternatives })
          }),
        record_event: ({ kind, text }) => record({ kind, text })
      })
    )
  )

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

export const agentTools = (agent: NodeName, outlets: ReadonlyArray<Outlet>, record: Recorder) => {
  const outletGroup = Action.group(...outlets.map(outletAction))
  const group = outletGroup.merge(TerminalTools).merge(AskTools).merge(RecordTools)

  const outletHandlers = outletGroup.toLayer(
    Object.fromEntries(
      outlets.map((outlet) => [outlet.name, ({ text }: typeof Letter.Type) => Effect.asVoid(outlet.send(text))])
    )
  )

  return {
    toolkit: Action.tools(group),
    handlers: Action.toolHandlers(group).pipe(
      Layer.provide(Layer.mergeAll(outletHandlers, terminalHandlers(agent), askHandlers(agent), recordHandlers(record)))
    )
  }
}

export const handledTools = (agent: NodeName, outlets: ReadonlyArray<Outlet>, record: Recorder) => {
  const tools = agentTools(agent, outlets, record)

  return Effect.provide(tools.toolkit, tools.handlers)
}
