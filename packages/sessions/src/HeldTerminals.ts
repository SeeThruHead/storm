import * as Local from "@storm/framework/Local.ts"
import { HolderGeneration, type NodeName, type TerminalId } from "@storm/kernel/Ids.ts"
import {
  Effect,
  Exit,
  FileSystem,
  HashMap,
  Layer,
  Option,
  Path,
  Ref,
  Schedule,
  Schema,
  Scope,
  Semaphore,
  Stream
} from "effect"
import { type Terminal, TerminalNotFound, TerminalStartFailed } from "./Terminal.ts"
import { TerminalActions } from "./TerminalActions.ts"
import { type StartRequest, Terminals } from "./Terminals.ts"

export class HolderMissing extends Schema.TaggedError<HolderMissing, { readonly brand: unique symbol }>()(
  "HolderMissing",
  { folder: Schema.String }
) {
  override get message() {
    return `No terminal holder answers in ${this.folder}; start one (STORM_ROLE=holder) first. Storm will not keep terminals itself, or they would die with the next restart.`
  }
}

const opened = (socket: string) => Local.client(TerminalActions, socket)

type Client = Effect.Success<ReturnType<typeof opened>>

type Holder = {
  readonly socket: string
  readonly rank: string
  readonly client: Client
  readonly scope: Scope.Closeable
}

const holderWait = "30 seconds"

const listWithin = "1 second"

export const socketSuffix = ".sock"

export const socketFor = (folder: string, generation: HolderGeneration) => `${folder}/${generation}${socketSuffix}`

const isGeneration = Schema.is(HolderGeneration)

const rankOf = (path: Path.Path, socket: string) => {
  const name = path.basename(socket, socketSuffix)

  return isGeneration(name) ? name : ""
}

export const newerThan = (path: Path.Path, socket: string, generation: HolderGeneration) =>
  rankOf(path, socket) > generation

const oldestFirst = (holders: Iterable<Holder>): ReadonlyArray<Holder> =>
  [...holders].toSorted((left, right) => left.rank.localeCompare(right.rank))

export const socketsIn = Effect.fn("HeldTerminals.socketsIn")(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const names = yield* fs.readDirectory(folder).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))

  return names.filter((name) => name.endsWith(socketSuffix)).map((name) => path.join(folder, name))
})

const unreachable = (owner: NodeName) =>
  new TerminalStartFailed({ owner, message: "No terminal holder is answering; try again in a moment." })

const notFound = (terminal: TerminalId) =>
  new TerminalNotFound({
    terminal,
    message: `No terminal ${terminal} is held on this machine; list the terminals to find the one you meant.`
  })

const ownerOnly = (owner: Option.Option<NodeName>) =>
  Option.match(owner, { onNone: () => ({}), onSome: (one) => ({ owner: one }) })

const answers = (holder: Holder) =>
  holder.client.ListTerminals({}).pipe(
    Effect.timeoutOption(listWithin),
    Effect.map(Option.isSome),
    Effect.catchTag("RpcClientError", () => Effect.succeed(false))
  )

export const layer = (folder: string): Layer.Layer<Terminals, HolderMissing, FileSystem.FileSystem | Path.Path> =>
  Layer.effect(
    Terminals,
    Effect.gen(function* () {
      const layerScope = yield* Effect.scope
      const path = yield* Path.Path
      const fs = yield* FileSystem.FileSystem
      const holders = yield* Ref.make(HashMap.empty<string, Holder>())
      const lock = yield* Semaphore.make(1)

      const open = Effect.fn("HeldTerminals.open")(function* (socket: string) {
        const scope = yield* Scope.fork(layerScope)
        const client = yield* opened(socket).pipe(Scope.provide(scope), Effect.orDie)
        const holder: Holder = { socket, rank: rankOf(path, socket), client, scope }

        return holder
      })

      const removed = (socket: string) => fs.remove(socket, { force: true }).pipe(Effect.ignore)

      const forgottenIfDead = (holder: Holder) =>
        Effect.flatMap(Local.listening(holder.socket), (alive) => (alive ? Effect.void : removed(holder.socket)))

      const listedBy = (holder: Holder, owner: Option.Option<NodeName>) =>
        holder.client.ListTerminals(ownerOnly(owner)).pipe(
          Effect.timeoutOption(listWithin),
          Effect.catchTag("RpcClientError", () => Effect.succeed(Option.none<ReadonlyArray<Terminal>>())),
          Effect.flatMap(
            Option.match({
              onSome: (listed) => Effect.succeed<ReadonlyArray<Terminal>>(listed),
              onNone: () => Effect.as(forgottenIfDead(holder), [])
            })
          )
        )

      const refreshed = Effect.gen(function* () {
        const found = yield* socketsIn(folder)
        const known = yield* Ref.get(holders)
        const unknown = found.filter((socket) => !HashMap.has(known, socket))
        const alive = yield* Effect.forEach(unknown, Local.listening, { concurrency: "unbounded" })
        yield* Effect.forEach(
          unknown.filter((_, at) => !alive[at]),
          removed,
          { discard: true }
        )
        const gone = [...HashMap.values(known)].filter((holder) => !found.includes(holder.socket))
        yield* Effect.forEach(gone, (holder) => Scope.close(holder.scope, Exit.void), { discard: true })

        const fresh = yield* Effect.forEach(
          unknown.filter((_, at) => alive[at]),
          open
        )

        const kept = gone.reduce((all, holder) => HashMap.remove(all, holder.socket), known)
        const now = fresh.reduce((all, holder) => HashMap.set(all, holder.socket, holder), kept)
        yield* Ref.set(holders, now)

        return oldestFirst(HashMap.values(now))
      }).pipe(lock.withPermit, Effect.provideService(Path.Path, path), Effect.provideService(FileSystem.FileSystem, fs))

      const ownerOf = Effect.fn("HeldTerminals.ownerOf")(function* (terminal: TerminalId) {
        const all = yield* refreshed

        const holding = yield* Effect.forEach(
          all,
          (holder) =>
            Effect.map(listedBy(holder, Option.none()), (listed) =>
              listed.some((one) => one.id === terminal) ? [holder] : []
            ),
          { concurrency: "unbounded" }
        )

        const found = holding.flat()[0]

        if (found === undefined) return yield* notFound(terminal)

        return found
      })

      yield* refreshed.pipe(
        Effect.flatMap((all) => Effect.forEach(all, answers, { concurrency: "unbounded" })),
        Effect.filterOrFail(
          (answered) => answered.some((yes) => yes),
          () => new HolderMissing({ folder })
        ),
        Effect.retry(Schedule.max([Schedule.spaced("200 millis"), Schedule.during(holderWait)]))
      )

      const start = Effect.fn("HeldTerminals.start")(function* (request: StartRequest) {
        const all = yield* refreshed
        const newest = all.at(-1)

        if (newest === undefined) return yield* unreachable(request.owner)

        return yield* newest.client.StartTerminal(request).pipe(
          Effect.catchTags({
            RpcClientError: () => Effect.fail(unreachable(request.owner)),
            KeyReused: Effect.die
          })
        )
      })

      return Terminals.of({
        start,
        list: (owner) =>
          refreshed.pipe(
            Effect.flatMap((all) =>
              Effect.forEach(all, (holder) => listedBy(holder, owner), { concurrency: "unbounded" })
            ),
            Effect.map((listed) => listed.flat())
          ),
        attach: (terminal) =>
          Stream.unwrap(
            Effect.map(ownerOf(terminal), (holder) =>
              holder.client.AttachTerminal({ id: terminal }).pipe(Stream.catchTag("RpcClientError", Stream.die))
            )
          ),
        write: (terminal, bytes) =>
          Effect.flatMap(ownerOf(terminal), (holder) =>
            holder.client
              .WriteTerminal({ id: terminal, bytes })
              .pipe(Effect.catchTags({ RpcClientError: Effect.die, InputOutOfOrder: Effect.die }))
          ),
        writeInOrder: (terminal, bytes, order) =>
          Effect.flatMap(ownerOf(terminal), (holder) =>
            holder.client
              .WriteTerminal({ id: terminal, bytes, order })
              .pipe(Effect.catchTag("RpcClientError", Effect.die))
          ),
        resize: (terminal, size) =>
          Effect.flatMap(ownerOf(terminal), (holder) =>
            holder.client.ResizeTerminal({ id: terminal, size }).pipe(Effect.catchTag("RpcClientError", Effect.die))
          ),
        stop: (terminal) =>
          Effect.flatMap(ownerOf(terminal), (holder) =>
            holder.client.StopTerminal({ id: terminal }).pipe(Effect.catchTag("RpcClientError", Effect.die))
          ),
        read: (terminal, maxBytes) =>
          Effect.flatMap(ownerOf(terminal), (holder) =>
            holder.client.ReadTerminal({ id: terminal, maxBytes }).pipe(Effect.catchTag("RpcClientError", Effect.die))
          )
      })
    })
  )
