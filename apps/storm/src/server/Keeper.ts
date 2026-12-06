import * as Local from "@storm/framework/Local.ts"
import * as HeldTerminals from "@storm/sessions/HeldTerminals.ts"
import { TerminalActions } from "@storm/sessions/TerminalActions.ts"
import * as TerminalHandlers from "@storm/sessions/TerminalHandlers.ts"
import * as TerminalKeeper from "@storm/sessions/keeper/TerminalKeeper.ts"
import { Effect, FileSystem, Layer, Option, Path, Schedule, Schema } from "effect"
import type { PlatformError } from "effect/PlatformError"
import type { SecureRandom } from "effect/crypto"
import type { Terminals } from "@storm/sessions/Terminals.ts"

export type Settings = {
  readonly data: string
  readonly home: string
  readonly shell: string
  readonly path: string
  readonly terminals: "in-process" | "held"
}

const scrollbackLimit = 1_048_576

const ownerOnly = 0o700

const socketOf = (data: string) => `${data}/holder/holder.sock`

const kept = Effect.fn("Keeper.kept")(function* (settings: Settings) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const directory = path.join(settings.data, "terminals")
  yield* fs.makeDirectory(directory, { recursive: true })

  return TerminalKeeper.layer({
    directory,
    scrollbackLimit,
    env: { PATH: settings.path, HOME: settings.home, TERM: "xterm-256color" },
    shell: [settings.shell, "-l"],
    home: settings.home
  })
})

const inProcess = (settings: Settings) => Layer.unwrap(kept(settings))

export class HolderMissing extends Schema.TaggedError<HolderMissing, { readonly brand: unique symbol }>()(
  "HolderMissing",
  { socket: Schema.String }
) {
  override get message() {
    return `No terminal holder answers on ${this.socket}; start storm-holder.service (or STORM_ROLE=holder) first. Storm will not keep terminals itself, or they would die with the next restart.`
  }
}

const holderWait = "30 seconds"

const reached = Effect.fn("Keeper.reached")(function* (socket: string) {
  yield* answering(socket).pipe(
    Effect.filterOrFail(
      (answers) => answers,
      () => new HolderMissing({ socket })
    ),
    Effect.retry(Schedule.max([Schedule.spaced("200 millis"), Schedule.during(holderWait)]))
  )

  return HeldTerminals.layer(socket)
})

export const layer = (
  settings: Settings
): Layer.Layer<
  Terminals,
  HolderMissing | PlatformError,
  FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom
> => (settings.terminals === "held" ? Layer.unwrap(reached(socketOf(settings.data))) : inProcess(settings))

export class HolderRunning extends Schema.TaggedError<HolderRunning, { readonly brand: unique symbol }>()(
  "HolderRunning",
  { socket: Schema.String }
) {
  override get message() {
    return `A terminal holder already answers on ${this.socket}; stop it before starting another.`
  }
}

const answering = (socket: string) =>
  Effect.scoped(Effect.flatMap(Local.client(TerminalActions, socket), (holder) => holder.ListTerminals({}))).pipe(
    Effect.timeoutOption("1 second"),
    Effect.map(Option.isSome),
    Effect.orElseSucceed(() => false)
  )

const claimed = Effect.fn("Keeper.claimed")(function* (socket: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  if (yield* answering(socket)) return yield* new HolderRunning({ socket })
  yield* fs.makeDirectory(path.dirname(socket), { recursive: true, mode: ownerOnly })
  yield* fs.chmod(path.dirname(socket), ownerOnly)
  yield* fs.remove(socket, { force: true })

  return Local.layer(TerminalActions, socket)
})

export const holder = (settings: Settings) =>
  Layer.unwrap(claimed(socketOf(settings.data))).pipe(
    Layer.provide(TerminalHandlers.handlers),
    Layer.provide(inProcess(settings))
  )
