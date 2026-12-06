import { generateId } from "@storm/kernel/Ids.ts"
import {
  Context,
  Deferred,
  Effect,
  Exit,
  Fiber,
  type FileSystem,
  HashMap,
  Layer,
  Option,
  Path,
  PubSub,
  Ref,
  Scope,
  Semaphore,
  Stream
} from "effect"
import type { SecureRandom } from "effect/crypto"
import * as Pty from "./Pty.ts"
import * as Scrollback from "./Scrollback.ts"
import * as ScrollbackFile from "./ScrollbackFile.ts"
import {
  type Command,
  type ExitCode,
  type Pid,
  type Size,
  type TerminalChunk,
  TerminalExited,
  TerminalId,
  TerminalNotFound,
  type TerminalStartFailed,
  type TerminalState
} from "./Terminal.ts"

export type KeptTerminal = {
  readonly id: TerminalId
  readonly pid: Pid
  readonly command: Command
  readonly cwd: string
  readonly size: Size
  readonly state: TerminalState
}

type Snapshot = {
  readonly scrollback: Scrollback.Scrollback
  readonly size: Size
  readonly state: TerminalState
}

type Kept = {
  readonly id: TerminalId
  readonly command: Command
  readonly cwd: string
  readonly pty: Pty.Pty
  readonly scope: Scope.Closeable
  readonly snapshot: Ref.Ref<Snapshot>
  readonly live: PubSub.PubSub<TerminalChunk>
  readonly lock: Semaphore.Semaphore
  readonly finished: Deferred.Deferred<ExitCode>
}

export type StartSpec = {
  readonly command: Command
  readonly cwd: string
  readonly size: Size
  readonly env?: Readonly<Record<string, string>>
}

export type KeeperOptions = {
  readonly directory: string
  readonly scrollbackLimit: number
  readonly env: Readonly<Record<string, string>>
}

const drainGrace = "1 second"

const describe = (kept: Kept, snapshot: Snapshot): KeptTerminal => ({
  id: kept.id,
  pid: kept.pty.pid,
  command: kept.command,
  cwd: kept.cwd,
  size: snapshot.size,
  state: snapshot.state
})

const isExited = (chunk: TerminalChunk) => chunk._tag === "Exited"

const replayThenLive = (snapshot: Snapshot, live: Stream.Stream<TerminalChunk>): Stream.Stream<TerminalChunk> => {
  const replay = Stream.succeed<TerminalChunk>({ _tag: "Scrollback", bytes: snapshot.scrollback.bytes })
  if (snapshot.state._tag === "Exited")
    return Stream.concat(replay, Stream.succeed({ _tag: "Exited", code: snapshot.state.code }))

  return Stream.concat(replay, live.pipe(Stream.takeUntil(isExited)))
}

export class TerminalKeeper extends Context.Service<
  TerminalKeeper,
  {
    start(spec: StartSpec): Effect.Effect<KeptTerminal, TerminalStartFailed>
    readonly list: Effect.Effect<ReadonlyArray<KeptTerminal>>
    attach(id: TerminalId): Stream.Stream<TerminalChunk, TerminalNotFound>
    write(id: TerminalId, bytes: Uint8Array): Effect.Effect<void, TerminalNotFound | TerminalExited>
    resize(id: TerminalId, size: Size): Effect.Effect<void, TerminalNotFound>
    recent(id: TerminalId, maxBytes: number): Effect.Effect<Uint8Array, TerminalNotFound>
    stop(id: TerminalId): Effect.Effect<ExitCode, TerminalNotFound>
  }
>()("@storm/sessions/keeper/TerminalKeeper") {
  static readonly layer = (
    options: KeeperOptions
  ): Layer.Layer<TerminalKeeper, never, FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom> =>
    Layer.effect(
      TerminalKeeper,
      Effect.gen(function* () {
        const keeperScope = yield* Effect.scope
        const services = yield* Effect.context<FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom>()
        const path = yield* Path.Path
        const terminals = yield* Ref.make(HashMap.empty<TerminalId, Kept>())

        const find = Effect.fn("TerminalKeeper.find")(function* (id: TerminalId) {
          const kept = yield* Ref.get(terminals)
          const found = HashMap.get(kept, id)
          if (Option.isNone(found)) return yield* new TerminalNotFound({ id })

          return found.value
        })

        const record = (kept: Kept, file: ScrollbackFile.ScrollbackFile) => (bytes: Uint8Array) =>
          Ref.updateAndGet(kept.snapshot, (snapshot) => ({
            ...snapshot,
            scrollback: Scrollback.append(snapshot.scrollback, bytes)
          })).pipe(
            Effect.flatMap((snapshot) => file.append(bytes, snapshot.scrollback)),
            Effect.andThen(PubSub.publish(kept.live, { _tag: "Output", bytes })),
            kept.lock.withPermit
          )

        const finish = (kept: Kept, code: ExitCode) =>
          Ref.update(kept.snapshot, (snapshot) => ({ ...snapshot, state: { _tag: "Exited" as const, code } })).pipe(
            Effect.andThen(PubSub.publish(kept.live, { _tag: "Exited", code })),
            kept.lock.withPermit,
            Effect.andThen(Deferred.succeed(kept.finished, code))
          )

        const watch = Effect.fn("TerminalKeeper.watch")(function* (kept: Kept, file: ScrollbackFile.ScrollbackFile) {
          const pump = yield* kept.pty.output.pipe(Stream.runForEach(record(kept, file)), Effect.forkScoped)
          const code = yield* kept.pty.exited

          yield* Fiber.join(pump).pipe(Effect.timeoutOption(drainGrace))
          yield* finish(kept, code)
        })

        const launch = Effect.fn("TerminalKeeper.launch")(function* (
          id: TerminalId,
          scope: Scope.Closeable,
          spec: StartSpec
        ) {
          const pty = yield* Pty.spawn({
            command: spec.command,
            cwd: spec.cwd,
            size: spec.size,
            env: { ...options.env, ...spec.env }
          })
          const file = yield* ScrollbackFile.open(path.join(options.directory, `${id}.log`))
          const live = yield* Effect.acquireRelease(PubSub.unbounded<TerminalChunk>(), PubSub.shutdown)
          const kept: Kept = {
            id,
            command: spec.command,
            cwd: spec.cwd,
            pty,
            scope,
            live,
            lock: yield* Semaphore.make(1),
            finished: yield* Deferred.make<ExitCode>(),
            snapshot: yield* Ref.make<Snapshot>({
              scrollback: Scrollback.empty(options.scrollbackLimit),
              size: spec.size,
              state: { _tag: "Running" }
            })
          }

          yield* watch(kept, file).pipe(Effect.forkScoped)

          return kept
        })

        const start = Effect.fn("TerminalKeeper.start")(function* (spec: StartSpec) {
          const id = yield* generateId(TerminalId)
          const scope = yield* Scope.fork(keeperScope)
          const kept = yield* launch(id, scope, spec).pipe(
            Scope.provide(scope),
            Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause)))
          )

          yield* Ref.update(terminals, HashMap.set(id, kept))

          const snapshot = yield* Ref.get(kept.snapshot)

          return describe(kept, snapshot)
        }, Effect.provide(services))

        const list = Ref.get(terminals).pipe(
          Effect.flatMap((kept) =>
            Effect.forEach(HashMap.toValues(kept), (one) => Effect.map(Ref.get(one.snapshot), (s) => describe(one, s)))
          ),
          Effect.withSpan("TerminalKeeper.list")
        )

        const attach = (id: TerminalId) =>
          Stream.unwrap(
            Effect.gen(function* () {
              const kept = yield* find(id)
              const [snapshot, subscription] = yield* kept.lock.withPermit(
                Effect.all([Ref.get(kept.snapshot), PubSub.subscribe(kept.live)])
              )

              return replayThenLive(snapshot, Stream.fromSubscription(subscription))
            })
          ).pipe(Stream.withSpan("TerminalKeeper.attach"))

        const write = Effect.fn("TerminalKeeper.write")(function* (id: TerminalId, bytes: Uint8Array) {
          const kept = yield* find(id)
          const { state } = yield* Ref.get(kept.snapshot)
          if (state._tag === "Exited") return yield* new TerminalExited({ id, code: state.code })

          yield* kept.pty.write(bytes)
        })

        const resize = Effect.fn("TerminalKeeper.resize")(function* (id: TerminalId, size: Size) {
          const kept = yield* find(id)

          yield* kept.pty.resize(size)
          yield* Ref.update(kept.snapshot, (snapshot) => ({ ...snapshot, size }))
        })

        const recent = Effect.fn("TerminalKeeper.recent")(function* (id: TerminalId, maxBytes: number) {
          const kept = yield* find(id)
          const { scrollback } = yield* Ref.get(kept.snapshot)

          return Scrollback.recent(scrollback, maxBytes)
        })

        const stop = Effect.fn("TerminalKeeper.stop")(function* (id: TerminalId) {
          const kept = yield* find(id)

          yield* kept.pty.hangUp
          const code = yield* Deferred.await(kept.finished)
          yield* Scope.close(kept.scope, Exit.void)
          yield* Ref.update(terminals, HashMap.remove(id))

          return code
        })

        return TerminalKeeper.of({ start, list, attach, write, resize, recent, stop })
      })
    )
}
