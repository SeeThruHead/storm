import { ActionKeys } from "@storm/framework/Once.ts"
import * as Local from "@storm/framework/Local.ts"
import { HolderGeneration, generateId } from "@storm/kernel/Ids.ts"
import * as HeldTerminals from "@storm/sessions/HeldTerminals.ts"
import { TerminalStartFailed, TerminalState } from "@storm/sessions/Terminal.ts"
import { TerminalActions } from "@storm/sessions/TerminalActions.ts"
import * as TerminalHandlers from "@storm/sessions/TerminalHandlers.ts"
import { type StartRequest, Terminals } from "@storm/sessions/Terminals.ts"
import * as TerminalKeeper from "@storm/sessions/keeper/TerminalKeeper.ts"
import { Context, Effect, FileSystem, Layer, Option, Path, Ref, Schedule } from "effect"
import type { PlatformError } from "effect/PlatformError"
import type { SecureRandom } from "effect/crypto"

export type Settings = {
  readonly data: string
  readonly home: string
  readonly shell: string
  readonly path: string
  readonly terminals: "in-process" | "held"
}

const scrollbackLimit = 1_048_576

const ownerOnly = 0o700

const lookForNewer = "2 seconds"

const lookForEnded = "1 second"

const folderOf = (data: string) => `${data}/holder`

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

export const layer = (
  settings: Settings
): Layer.Layer<
  Terminals,
  HeldTerminals.HolderMissing | PlatformError,
  FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom
> => (settings.terminals === "held" ? HeldTerminals.layer(folderOf(settings.data)) : inProcess(settings))

const handingOver = (request: StartRequest) =>
  new TerminalStartFailed({
    owner: request.owner,
    message: "This terminal holder is handing over to a newer one; start the terminal again."
  })

const refusingWhile = (draining: Ref.Ref<boolean>) =>
  Layer.effect(
    Terminals,
    Effect.map(Terminals, (base) =>
      Terminals.of({
        ...base,
        start: (request) =>
          Effect.flatMap(Ref.get(draining), (now) => (now ? Effect.fail(handingOver(request)) : base.start(request)))
      })
    )
  )

const served = (keeper: Context.Context<Terminals>, socket: string, draining: Ref.Ref<boolean>) =>
  Local.layer(TerminalActions, socket).pipe(
    Layer.provide(TerminalHandlers.handlers),
    Layer.provide(ActionKeys.memory),
    Layer.provideMerge(refusingWhile(draining)),
    Layer.provide(Layer.succeedContext(keeper))
  )

const answering = (socket: string) =>
  Effect.scoped(Effect.flatMap(Local.client(TerminalActions, socket), (holder) => holder.ListTerminals({}))).pipe(
    Effect.timeoutOption("1 second"),
    Effect.map(Option.isSome),
    Effect.orElseSucceed(() => false)
  )

const newerAnswers = Effect.fn("Keeper.newerAnswers")(function* (folder: string, generation: HolderGeneration) {
  const path = yield* Path.Path
  const sockets = yield* HeldTerminals.socketsIn(folder)
  const newer = sockets.filter((socket) => HeldTerminals.newerThan(path, socket, generation))
  const answered = yield* Effect.forEach(newer, answering, { concurrency: "unbounded" })

  return answered.some((yes) => yes)
})

const noneRunning = (terminals: Terminals["Service"]) =>
  Effect.map(terminals.list(Option.none()), (all) =>
    all.every((terminal) => TerminalState.isAnyOf(["Exited"])(terminal.state))
  )

const anotherAnswers = Effect.fn("Keeper.anotherAnswers")(function* (folder: string, own: string) {
  const sockets = yield* HeldTerminals.socketsIn(folder)

  const answered = yield* Effect.forEach(
    sockets.filter((socket) => socket !== own),
    answering,
    { concurrency: "unbounded" }
  )

  return answered.some((yes) => yes)
})

const restoredUnlessAnother = Effect.fn("Keeper.restoredUnlessAnother")(function* (
  settings: Settings,
  socket: string,
  terminals: Terminals["Service"]
) {
  const path = yield* Path.Path
  const another = yield* anotherAnswers(folderOf(settings.data), socket)

  if (another) return

  const restored = yield* TerminalKeeper.restore(path.join(settings.data, "terminals")).pipe(
    Effect.provideService(Terminals, terminals)
  )

  yield* Effect.logInfo("terminals restored after a restart", { "terminals.restored": restored })
})

export const holder = Effect.fn("Keeper.holder")(function* (settings: Settings) {
  const fs = yield* FileSystem.FileSystem
  const folder = folderOf(settings.data)
  yield* fs.makeDirectory(folder, { recursive: true, mode: ownerOnly })
  yield* fs.chmod(folder, ownerOnly)
  const generation = yield* generateId(HolderGeneration)
  const socket = HeldTerminals.socketFor(folder, generation)
  const draining = yield* Ref.make(false)
  yield* Effect.addFinalizer(() => fs.remove(socket, { force: true }).pipe(Effect.ignore))
  const keeper = yield* Layer.build(inProcess(settings))
  yield* restoredUnlessAnother(settings, socket, Context.get(keeper, Terminals))
  const built = yield* Layer.build(served(keeper, socket, draining))
  const terminals = Context.get(built, Terminals)
  yield* Effect.logInfo("terminal holder listening", { "holder.generation": generation, socket })

  yield* newerAnswers(folder, generation).pipe(
    Effect.repeat({ schedule: Schedule.spaced(lookForNewer), until: (found) => found })
  )
  yield* Ref.set(draining, true)
  yield* Effect.logInfo("a newer terminal holder answers; handing over", { "holder.generation": generation })
  yield* noneRunning(terminals).pipe(Effect.repeat({ schedule: Schedule.spaced(lookForEnded), until: (done) => done }))
  yield* Effect.logInfo("every terminal has ended; this holder exits", { "holder.generation": generation })
})
