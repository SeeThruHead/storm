import { NodeName, TerminalId, generateId } from "@storm/kernel/Ids.ts"
import {
  Bytes,
  Clock,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  FileSystem,
  HashMap,
  Layer,
  Option,
  Path,
  PubSub,
  Ref,
  Schedule,
  Schema,
  Scope,
  Semaphore,
  SynchronizedRef,
  Stream
} from "effect"
import type { SecureRandom } from "effect/crypto"
import {
  type InputOrder as TerminalInputOrder,
  type Recent,
  Terminal,
  TerminalChunk,
  TerminalExited,
  TerminalNotFound,
  type TerminalSize,
  TerminalStartFailed,
  TerminalState,
  stripAnsi
} from "../Terminal.ts"
import { type Restoring, type StartRequest, Terminals } from "../Terminals.ts"
import * as InputOrder from "../InputOrder.ts"
import * as Pty from "./Pty.ts"
import * as Records from "./Records.ts"
import * as Restore from "./Restore.ts"
import * as Scrollback from "./Scrollback.ts"
import * as ScrollbackFile from "./ScrollbackFile.ts"

export type KeeperOptions = {
  readonly directory: string
  readonly scrollbackLimit: number
  readonly env: Readonly<Record<string, string>>
  readonly shell: Pty.Command
  readonly home: string
  readonly folderEvery?: Duration.Input
}

type Snapshot = {
  readonly scrollback: Scrollback.Scrollback
  readonly size: TerminalSize
  readonly state: TerminalState
}

type Kept = {
  readonly terminal: Terminal
  readonly pty: Pty.Pty
  readonly scope: Scope.Closeable
  readonly snapshot: Ref.Ref<Snapshot>
  readonly live: PubSub.PubSub<TerminalChunk>
  readonly lock: Semaphore.Semaphore
  readonly finished: Deferred.Deferred<number>
  readonly recorded: Ref.Ref<Recorded>
  readonly inputs: SynchronizedRef.SynchronizedRef<InputOrder.Expected>
}

type Recorded = {
  readonly state: Restore.RecordState
  readonly lastActive: number
  readonly writtenAt: number
  readonly folder: string | undefined
}

type Plan = {
  readonly terminal: Terminal
  readonly command: Pty.Command
}

const drainGrace = "1 second"

const drainLimit = "10 seconds"

const activeEvery = 5_000

const folderEvery = "10 seconds"

const encoder = new TextEncoder()

const noteLine = (note: string) => encoder.encode(`\r\n${note}\r\n`)

const decoder = new TextDecoder()

const isExited = TerminalChunk.isAnyOf(["Exited"])

const replayThenLive = (snapshot: Snapshot, live: Stream.Stream<TerminalChunk>): Stream.Stream<TerminalChunk> => {
  const replay = Stream.succeed<TerminalChunk>(
    TerminalChunk.cases.Scrollback.make({ bytes: snapshot.scrollback.bytes })
  )

  if (TerminalState.isAnyOf(["Exited"])(snapshot.state)) return Stream.concat(replay, Stream.succeed(snapshot.state))

  return Stream.concat(replay, live.pipe(Stream.takeUntil(isExited)))
}

const current = (kept: Kept, snapshot: Snapshot): Terminal => ({
  ...kept.terminal,
  size: snapshot.size,
  state: snapshot.state
})

const notFound = (terminal: TerminalId) =>
  new TerminalNotFound({
    terminal,
    message: `No terminal ${terminal} is kept on this machine; list the terminals to find the one you meant.`
  })

const exited = (terminal: TerminalId, code: number) =>
  new TerminalExited({
    terminal,
    code,
    message: `Terminal ${terminal} has exited with code ${code}; start a new one to type into.`
  })

const refusedStart = (owner: NodeName, message: string) => new TerminalStartFailed({ owner, message })

const planned = Effect.fnUntraced(function* (options: KeeperOptions, request: StartRequest, ordinal: number) {
  const command = request.command ?? options.shell

  const runnable = yield* Schema.decodeUnknownEffect(Pty.Command)(command).pipe(
    Effect.mapError(() => refusedStart(request.owner, "There is no command to run."))
  )

  const id = request.restoring?.id ?? request.id ?? (yield* generateId(TerminalId))

  const terminal = yield* Schema.decodeEffect(Terminal)({
    id,
    node: request.restoring?.node ?? `${request.owner}-terminal-${ordinal}`,
    owner: request.owner,
    title: request.title ?? runnable.join(" "),
    cwd: request.cwd ?? options.home,
    command: runnable,
    size: request.size,
    state: TerminalState.cases.Running.make({})
  }).pipe(Effect.mapError(() => refusedStart(request.owner, "The terminal's name, title or folder is not valid.")))

  const plan: Plan = { terminal, command: runnable }

  return plan
})

export const layer = (
  options: KeeperOptions
): Layer.Layer<Terminals, never, FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom> =>
  Layer.effect(
    Terminals,
    Effect.gen(function* () {
      const keeperScope = yield* Effect.scope
      const services = yield* Effect.context<FileSystem.FileSystem | Path.Path | SecureRandom.SecureRandom>()
      const path = yield* Path.Path
      const terminals = yield* Ref.make(HashMap.empty<TerminalId, Kept>())
      const started = yield* Ref.make(0)

      const find = Effect.fn("TerminalKeeper.find")(function* (id: TerminalId) {
        const kept = yield* Ref.get(terminals)
        const found = HashMap.get(kept, id)

        if (Option.isNone(found)) return yield* notFound(id)

        return found.value
      })

      const written = (kept: Kept, recorded: Recorded) =>
        Records.write(options.directory, {
          terminal: kept.terminal,
          state: recorded.state,
          lastActive: recorded.lastActive,
          ...(recorded.folder === undefined ? {} : { folder: recorded.folder })
        }).pipe(Effect.provide(services))

      const recordAs = Effect.fn("TerminalKeeper.recordAs")(function* (kept: Kept, state: Restore.RecordState) {
        const now = yield* Clock.currentTimeMillis
        const recorded = yield* Ref.updateAndGet(kept.recorded, (before) => ({ ...before, state, writtenAt: now }))
        yield* written(kept, recorded)
      })

      const noteActive = Effect.fn("TerminalKeeper.noteActive")(function* (kept: Kept) {
        const now = yield* Clock.currentTimeMillis
        const before = yield* Ref.get(kept.recorded)

        if (now - before.writtenAt < activeEvery) return
        const recorded = yield* Ref.updateAndGet(kept.recorded, (was) => ({ ...was, lastActive: now, writtenAt: now }))
        yield* written(kept, recorded)
      })

      const record = (kept: Kept, file: ScrollbackFile.ScrollbackFile) => (bytes: Uint8Array) =>
        Ref.updateAndGet(kept.snapshot, (snapshot) => ({
          ...snapshot,
          scrollback: Scrollback.append(snapshot.scrollback, bytes)
        })).pipe(
          Effect.flatMap((snapshot) => file.append(bytes, snapshot.scrollback)),
          Effect.andThen(PubSub.publish(kept.live, TerminalChunk.cases.Output.make({ bytes }))),
          kept.lock.withPermit,
          Effect.andThen(noteActive(kept))
        )

      const folderNow = (kept: Kept) =>
        FileSystem.FileSystem.use((fs) => fs.readLink(`/proc/${kept.pty.pid}/cwd`)).pipe(
          Effect.option,
          Effect.provide(services)
        )

      const folderSampled = Effect.fn("TerminalKeeper.folderSampled")(function* (kept: Kept) {
        const now = yield* folderNow(kept)
        const before = yield* Ref.get(kept.recorded)

        if (Option.isNone(now) || now.value === (before.folder ?? kept.terminal.cwd)) return
        const recorded = yield* Ref.updateAndGet(kept.recorded, (was) => ({ ...was, folder: now.value }))
        yield* written(kept, recorded)
      })

      const everyFolderSampled = Ref.get(terminals).pipe(
        Effect.flatMap((all) => Effect.forEach(HashMap.toValues(all), folderSampled, { discard: true }))
      )

      yield* everyFolderSampled.pipe(
        Effect.repeat(Schedule.spaced(options.folderEvery ?? folderEvery)),
        Effect.forkScoped
      )

      const exitRecorded = Effect.fn("TerminalKeeper.exitRecorded")(function* (kept: Kept, code: number) {
        const { state } = yield* Ref.get(kept.recorded)

        if (Restore.RecordState.isAnyOf(["Stopped"])(state)) return
        yield* recordAs(kept, Restore.RecordState.cases.Exited.make({ code }))
      })

      const finish = (kept: Kept, code: number) =>
        exitRecorded(kept, code).pipe(
          Effect.andThen(
            Ref.update(kept.snapshot, (snapshot) => ({
              ...snapshot,
              state: TerminalState.cases.Exited.make({ code })
            })).pipe(
              Effect.andThen(PubSub.publish(kept.live, TerminalChunk.cases.Exited.make({ code }))),
              kept.lock.withPermit
            )
          ),
          Effect.andThen(Deferred.succeed(kept.finished, code))
        )

      const drained: (kept: Kept, pump: Fiber.Fiber<void>) => Effect.Effect<void> = Effect.fnUntraced(function* (
        kept: Kept,
        pump: Fiber.Fiber<void>
      ) {
        const before = yield* Ref.get(kept.snapshot)
        const joined = yield* Fiber.join(pump).pipe(Effect.timeoutOption(drainGrace))
        const after = yield* Ref.get(kept.snapshot)

        if (Option.isSome(joined) || after.scrollback === before.scrollback) return
        yield* drained(kept, pump)
      })

      const watch = Effect.fn("TerminalKeeper.watch")(function* (kept: Kept, file: ScrollbackFile.ScrollbackFile) {
        const pump = yield* kept.pty.output.pipe(Stream.runForEach(record(kept, file)), Effect.forkScoped)
        const code = yield* kept.pty.exited

        yield* drained(kept, pump).pipe(Effect.timeoutOption(drainLimit))
        yield* finish(kept, code)
      })

      const launch = Effect.fn("TerminalKeeper.launch")(function* (
        plan: Plan,
        scope: Scope.Closeable,
        restoring: Restoring | undefined
      ) {
        const { terminal } = plan

        const earlier =
          restoring === undefined ? new Uint8Array() : yield* Records.earlierOutput(options.directory, terminal.id)

        const replayed = restoring === undefined ? earlier : Bytes.concat([earlier, noteLine(restoring.note)])
        const scrollback = Scrollback.append(Scrollback.empty(options.scrollbackLimit), replayed)
        const now = yield* Clock.currentTimeMillis

        const pty = yield* Pty.spawn({
          command: plan.command,
          cwd: terminal.cwd,
          size: terminal.size,
          env: options.env
        }).pipe(Effect.mapError((failed) => refusedStart(terminal.owner, failed.message)))

        const file = yield* ScrollbackFile.open(path.join(options.directory, `${terminal.id}.log`))
        yield* file.append(replayed, scrollback)
        const live = yield* Effect.acquireRelease(PubSub.unbounded<TerminalChunk>(), PubSub.shutdown)

        const kept: Kept = {
          terminal,
          pty,
          scope,
          live,
          lock: yield* Semaphore.make(1),
          finished: yield* Deferred.make<number>(),
          inputs: yield* SynchronizedRef.make(InputOrder.nobodyYet),
          recorded: yield* Ref.make<Recorded>({
            state: Restore.RecordState.cases.Running.make({}),
            lastActive: now,
            writtenAt: now,
            folder: undefined
          }),
          snapshot: yield* Ref.make<Snapshot>({
            scrollback,
            size: terminal.size,
            state: terminal.state
          })
        }

        yield* recordAs(kept, Restore.RecordState.cases.Running.make({}))
        yield* watch(kept, file).pipe(Effect.forkScoped)

        return kept
      })

      const start = Effect.fn("TerminalKeeper.start")(function* (request: StartRequest) {
        const running = yield* Ref.get(terminals)

        if (request.id !== undefined && HashMap.has(running, request.id)) {
          return yield* refusedStart(request.owner, "A terminal with that id is already running.")
        }

        const ordinal = yield* Ref.updateAndGet(started, (count) => count + 1)
        const plan = yield* planned(options, request, ordinal)
        const scope = yield* Scope.fork(keeperScope)

        const kept = yield* launch(plan, scope, request.restoring).pipe(
          Scope.provide(scope),
          Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause)))
        )

        yield* Ref.update(terminals, HashMap.set(plan.terminal.id, kept))

        return plan.terminal
      }, Effect.provide(services))

      const list = Effect.fn("TerminalKeeper.list")(function* (owner: Option.Option<NodeName>) {
        const kept = yield* Ref.get(terminals)

        const all = yield* Effect.forEach(HashMap.toValues(kept), (one) =>
          Effect.map(Ref.get(one.snapshot), (snapshot) => current(one, snapshot))
        )

        return Option.match(owner, {
          onNone: () => all,
          onSome: (name) => all.filter((terminal) => terminal.owner === name)
        })
      })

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

      const running = Effect.fnUntraced(function* (id: TerminalId) {
        const kept = yield* find(id)
        const { state } = yield* Ref.get(kept.snapshot)

        if (TerminalState.isAnyOf(["Exited"])(state)) return yield* exited(id, state.code)

        return kept
      })

      const write = Effect.fn("TerminalKeeper.write")(function* (id: TerminalId, bytes: Uint8Array) {
        const kept = yield* running(id)

        yield* kept.pty.write(bytes)
      })

      const writeInOrder = Effect.fn("TerminalKeeper.writeInOrder")(function* (
        id: TerminalId,
        bytes: Uint8Array,
        order: TerminalInputOrder
      ) {
        const kept = yield* running(id)

        yield* InputOrder.appliedInOrder(kept.inputs, id, order, kept.pty.write(bytes))
      })

      const resize = Effect.fn("TerminalKeeper.resize")(function* (id: TerminalId, size: TerminalSize) {
        const kept = yield* find(id)

        yield* kept.pty.resize(size)
        yield* Ref.update(kept.snapshot, (snapshot) => ({ ...snapshot, size }))
      })

      const read = Effect.fn("TerminalKeeper.read")(function* (id: TerminalId, maxBytes: number) {
        const kept = yield* find(id)
        const { scrollback } = yield* Ref.get(kept.snapshot)

        const recent: Recent = { text: stripAnsi(decoder.decode(Scrollback.recent(scrollback, maxBytes))) }

        return recent
      })

      const stop = Effect.fn("TerminalKeeper.stop")(function* (id: TerminalId) {
        const kept = yield* find(id)

        yield* recordAs(kept, Restore.RecordState.cases.Stopped.make({}))
        yield* kept.pty.hangUp
        yield* Deferred.await(kept.finished)
        yield* Scope.close(kept.scope, Exit.void)
        yield* Ref.update(terminals, HashMap.remove(id))
      })

      return Terminals.of({ start, list, attach, write, writeInOrder, resize, read, stop })
    })
  )

export const restore = Effect.fn("TerminalKeeper.restore")(function* (directory: string) {
  const terminals = yield* Terminals
  const records = yield* Records.readAll(directory)
  const restores = Restore.plan(records)
  yield* Effect.forEach(
    restores,
    ({ record, command, cwd, note }) =>
      terminals
        .start({
          owner: record.terminal.owner,
          command,
          cwd,
          size: record.terminal.size,
          title: record.terminal.title,
          restoring: { id: record.terminal.id, node: record.terminal.node, note }
        })
        .pipe(
          Effect.catch((cause) =>
            Effect.logWarning("a terminal could not be restored", { "terminal.id": record.terminal.id, cause })
          )
        ),
    { discard: true }
  )

  return restores.length
})
