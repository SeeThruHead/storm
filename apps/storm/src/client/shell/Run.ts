import { Effect, Schema, Stream } from "effect"
import { Command, Subscription, UiSchema } from "effect/ui"
import * as Commands from "./Commands.ts"
import type { Command as StormCommand } from "./Commands.ts"
import * as GraphCommands from "./GraphCommands.ts"
import * as InboxCommands from "./InboxCommands.ts"
import { Live } from "./Live.ts"
import { OutboxSender } from "./OutboxSender.ts"
import * as PreferencesCommands from "./PreferencesCommands.ts"
import * as PressQueue from "./PressQueue.ts"
import * as SettingsCommands from "./SettingsCommands.ts"
import { StormApi } from "./StormApi.ts"

export const AskedFields = { name: Schema.String, args: Schema.Json }

export type AskedFor = { readonly name: string; readonly args: Schema.Json }

export const asked = <A extends Schema.Json, I>(command: StormCommand<A, I>, args: NoInfer<A>): AskedFor => ({
  name: command.name,
  args
})

const catalog: ReadonlyMap<string, Commands.Asked> = new Map(
  [Commands, GraphCommands, InboxCommands, PreferencesCommands, PressQueue, SettingsCommands]
    .flatMap((module) => Object.values(module))
    .filter(Commands.isAsked)
    .map((command) => [command.name, command])
)

const unknownCommand = (name: string) => Effect.logWarning(`No Storm command is called ${name}`)

export class Run extends Command.Service<Run>()("storm/client/Run", {
  args: AskedFields,
  mode: "concurrent"
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const live = yield* Live
      const api = yield* StormApi
      const outbox = yield* OutboxSender

      return ({ name, args }: AskedFor) =>
        (catalog.get(name)?.runAsked(args) ?? unknownCommand(name)).pipe(
          Effect.provideService(Live, live),
          Effect.provideService(StormApi, api),
          Effect.provideService(OutboxSender, outbox)
        )
    })
  )
}

export const ran = (request: AskedFor) => Run.make(request)

export const whileShown = (name: string, work: Effect.Effect<void, never, Commands.Needs>) =>
  Subscription.make(name, Stream.fromEffect(work).pipe(Stream.drain))

export const Asking = UiSchema.TaggedEnum({ Asked: AskedFields })

export type Asking = typeof Asking.Type

export const ask = <A extends Schema.Json, I>(command: StormCommand<A, I>, args: NoInfer<A>): Asking =>
  Asking.Asked(asked(command, args))
