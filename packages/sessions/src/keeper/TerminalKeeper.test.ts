import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { InputWriter, NodeName, TerminalId, generateId } from "@storm/kernel/Ids.ts"
import {
  Bytes,
  Config,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  PlatformError,
  Predicate,
  Ref,
  Schedule,
  Schema,
  Stream
} from "effect"
import { SecureRandom } from "effect/crypto"
import { FetchHttpClient, HttpClient } from "effect/http"
import { InputSeq, TerminalChunk } from "../Terminal.ts"
import type { InputOrder, InputOutOfOrder, TerminalExited, TerminalNotFound } from "../Terminal.ts"
import { Terminals } from "../Terminals.ts"
import * as Typing from "../Typing.ts"
import * as Restore from "./Restore.ts"
import * as TerminalKeeper from "./TerminalKeeper.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const scrollbackLimit = 64 * 1024
const size = { cols: 120, rows: 40 }
const home = "/"
const worker = NodeName.make("storm-worker-3")
const lead = NodeName.make("storm-lead")

class ProcessGone extends Schema.TaggedError<ProcessGone, { readonly brand: unique symbol }>()("ProcessGone", {
  pid: Schema.Int
}) {}

const keeperOn = Effect.fnUntraced(function* (directory: string, services: Layer.Layer<BunServices.BunServices>) {
  const path = yield* Config.String("PATH")

  return TerminalKeeper.layer({
    directory,
    scrollbackLimit,
    env: { PATH: path, TERM: "xterm-256color", PS1: "$ " },
    shell: ["bash", "--norc", "--noprofile", "-i"],
    home,
    folderEvery: "100 millis"
  }).pipe(Layer.provide(Layer.mergeAll(services, SecureRandom.layerWebCrypto)))
})

const keeperIn = (directory: string) => keeperOn(directory, BunServices.layer)

const noProc = (path: string) =>
  PlatformError.systemError({ _tag: "NotFound", module: "FileSystem", method: "readLink", pathOrDescriptor: path })

const withoutProc = Layer.effect(
  FileSystem.FileSystem,
  FileSystem.FileSystem.use((fs) =>
    Effect.succeed(FileSystem.FileSystem.of({ ...fs, readLink: (path) => Effect.fail(noProc(path)) }))
  )
).pipe(Layer.provideMerge(BunServices.layer))

const scrollbackDirectory = FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped())

const withKeeper = <A, E>(body: (directory: string) => Effect.Effect<A, E, Terminals | BunServices.BunServices>) =>
  scrollbackDirectory.pipe(
    Effect.flatMap((directory) =>
      keeperIn(directory).pipe(Effect.flatMap((keeper) => body(directory).pipe(Effect.provide(keeper))))
    ),
    Effect.scoped,
    Effect.provide(BunServices.layer)
  )

const startIn = (cwd: string, command: ReadonlyArray<string> | undefined) =>
  Terminals.use((terminals) => terminals.start({ owner: worker, cwd, size, ...(command ? { command } : {}) }))

type KeeperRun = <A, E>(
  body: Effect.Effect<A, E, Terminals | BunServices.BunServices>
) => Effect.Effect<A, E | Effect.Error<ReturnType<typeof keeperIn>>, BunServices.BunServices>

const withRestarts = <A, E>(
  body: (directory: string, keeper: KeeperRun) => Effect.Effect<A, E, BunServices.BunServices>
) =>
  scrollbackDirectory.pipe(
    Effect.flatMap((directory) =>
      body(directory, (run) =>
        keeperIn(directory).pipe(Effect.flatMap((keeper) => Effect.scoped(Effect.provide(run, keeper))))
      )
    ),
    Effect.scoped,
    Effect.provide(BunServices.layer)
  )

const contains = (haystack: Uint8Array, needle: Uint8Array) => Buffer.from(haystack).includes(Buffer.from(needle))

const bytesOf = (chunk: TerminalChunk) => (TerminalChunk.isAnyOf(["Exited"])(chunk) ? new Uint8Array(0) : chunk.bytes)

const allBytes = (chunks: ReadonlyArray<TerminalChunk>) => Bytes.concat(chunks.map(bytesOf))

const readUntil = <E>(chunks: Stream.Stream<TerminalChunk, E>, needle: string) =>
  chunks.pipe(
    Stream.mapAccum(
      () => new Uint8Array(0),
      (seen, chunk) => {
        const next = Bytes.concat([seen, bytesOf(chunk)])

        return [next, [next]]
      }
    ),
    Stream.takeUntil((seen) => contains(seen, encoder.encode(needle))),
    Stream.runLast,
    Effect.map(Option.getOrElse(() => new Uint8Array(0))),
    Effect.timeout("10 seconds")
  )

const collect = <E>(chunks: Stream.Stream<TerminalChunk, E>) =>
  chunks.pipe(Stream.runCollect, Effect.timeout("20 seconds"))

const type = (id: TerminalId, line: string) =>
  Terminals.use((terminals) => terminals.write(id, encoder.encode(`${line}\n`)))

const attachUntil = (id: TerminalId, needle: string) =>
  Terminals.use((terminals) => readUntil(terminals.attach(id), needle))

const startShell = Terminals.use((terminals) => terminals.start({ owner: worker, size }))

const run = (command: ReadonlyArray<string>) =>
  Terminals.use((terminals) => terminals.start({ owner: worker, command, cwd: home, size }))

const isAlive = (pid: number) =>
  Effect.try({ try: () => process.kill(pid, 0), catch: () => new ProcessGone({ pid }) }).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false)
  )

const numberAfter = (label: string, seen: Uint8Array) =>
  Number(new RegExp(`${label}=(\\d+)`).exec(decoder.decode(seen))?.[1])

const shellPid = (id: TerminalId) =>
  type(id, "echo PID=$$ ready-$((40 + 2))").pipe(
    Effect.andThen(attachUntil(id, "ready-42")),
    Effect.map((seen) => numberAfter("PID", seen))
  )

const fetchText = (url: string) =>
  HttpClient.get(url).pipe(
    Effect.flatMap((response) => response.text),
    Effect.provide(FetchHttpClient.layer)
  )

const firstChunk = (id: TerminalId) =>
  Terminals.use((terminals) => terminals.attach(id).pipe(Stream.runHead, Effect.map(Option.getOrThrow)))

const serveScript =
  "const s = Bun.serve({ port: 0, fetch: () => new Response('alive') }); console.log('PORT=' + s.port + ' PID=' + process.pid)"

describe("TerminalKeeper", () => {
  it.live("a shell's output arrives byte for byte", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminal = yield* startShell

        yield* type(terminal.id, String.raw`printf 'BEGIN\001\002\377\tEND\n'`)
        const seen = yield* attachUntil(terminal.id, "END\r\n")

        const expected = Bytes.concat([
          encoder.encode("BEGIN"),
          Uint8Array.of(1, 2, 0xff, 9),
          encoder.encode("END\r\n")
        ])

        assert.isTrue(contains(seen, expected))
      })
    )
  )

  it.live("a terminal with no command runs the shell in the home folder, as a node of its owner", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminal = yield* startShell

        assert.deepStrictEqual(
          [terminal.node, terminal.owner, terminal.cwd, terminal.command[0], terminal.state._tag],
          ["storm-worker-3-terminal-1", worker, home, "bash", "Running"]
        )
      })
    )
  )

  it.live("a client that detaches and reattaches sees the scrollback first", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminal = yield* startShell

        yield* type(terminal.id, "echo first-$((40 + 2))")
        yield* attachUntil(terminal.id, "first-42")
        const replay = yield* firstChunk(terminal.id)

        assert.strictEqual(replay._tag, "Scrollback")
        assert.isTrue(contains(bytesOf(replay), encoder.encode("first-42")))
      })
    )
  )

  it.live("a dev server keeps serving while no client is attached and after one reattaches", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminal = yield* run(["bun", "-e", serveScript])
        const seen = yield* attachUntil(terminal.id, "\n")
        const url = `http://127.0.0.1:${numberAfter("PORT", seen)}/`

        const detached = yield* fetchText(url)
        yield* firstChunk(terminal.id)
        const reattached = yield* fetchText(url)
        const running = yield* isAlive(numberAfter("PID", seen))

        assert.deepStrictEqual([detached, reattached, running], ["alive", "alive", true])
      })
    )
  )

  it.live("closing the keeper's scope leaves no process behind, background jobs included", () =>
    Effect.gen(function* () {
      const pids = yield* withKeeper(() =>
        Effect.gen(function* () {
          const terminal = yield* startShell

          yield* type(terminal.id, "sleep 1000 & echo BG=$! PID=$$ ready-$((40 + 2))")
          const seen = yield* attachUntil(terminal.id, "ready-42")

          return [numberAfter("PID", seen), numberAfter("BG", seen)]
        })
      )

      const alive = yield* Effect.forEach(pids, isAlive)

      assert.isTrue(pids.every(Number.isInteger))
      assert.deepStrictEqual(alive, [false, false])
    })
  )

  it.live("stopping a terminal ends its program and forgets it", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        const terminal = yield* startShell
        const pid = yield* shellPid(terminal.id)

        yield* terminals.stop(terminal.id)
        const running = yield* isAlive(pid)
        const kept = yield* terminals.list(Option.none())
        const refused = yield* Effect.flip(terminals.write(terminal.id, encoder.encode("x")))

        assert.isFalse(running)
        assert.deepStrictEqual(kept, [])
        assert.strictEqual(refused._tag, "TerminalNotFound")
      })
    )
  )

  it.live("a program that exits ends every attached stream with its exit code and refuses input", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        const terminal = yield* run(["sh", "-c", "printf done; exit 3"])
        const chunks = yield* collect(terminals.attach(terminal.id))
        const replay = yield* collect(terminals.attach(terminal.id))
        const refused = yield* Effect.flip(terminals.write(terminal.id, encoder.encode("x")))
        const listed = yield* terminals.list(Option.none())

        assert.deepStrictEqual(chunks.at(-1), { _tag: "Exited", code: 3 })
        assert.strictEqual(decoder.decode(allBytes(chunks)), "done")
        assert.deepStrictEqual(
          replay.map((chunk) => chunk._tag),
          ["Scrollback", "Exited"]
        )
        assert.strictEqual(refused._tag, "TerminalExited")
        assert.include(refused.message, "exited with code 3")
        assert.deepStrictEqual(
          listed.map((one) => one.state),
          [{ _tag: "Exited", code: 3 }]
        )
      })
    )
  )

  it.live("live chunks arrive in order and match what an agent reads back", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        const terminal = yield* run(["seq", "1", "5000"])
        const chunks = yield* collect(terminals.attach(terminal.id))
        const recent = yield* terminals.read(terminal.id, scrollbackLimit)
        const expected = Array.from({ length: 5000 }, (_, index) => `${index + 1}\r\n`).join("")

        assert.strictEqual(decoder.decode(allBytes(chunks)), expected)
        assert.strictEqual(recent.text, expected)
      })
    )
  )

  it.live("an agent reads recent output as plain text, colours removed", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        const terminal = yield* run(["printf", String.raw`\033[32mgreen\033[0m and plain`])

        yield* collect(terminals.attach(terminal.id))
        const recent = yield* terminals.read(terminal.id, 9)

        assert.strictEqual(recent.text, "and plain")
      })
    )
  )

  it.live("resizing changes what the program sees", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        const terminal = yield* startShell

        yield* terminals.resize(terminal.id, { cols: 100, rows: 30 })
        yield* type(terminal.id, "stty size")
        const seen = yield* attachUntil(terminal.id, "30 100")
        const kept = yield* terminals.list(Option.none())

        assert.isTrue(contains(seen, encoder.encode("30 100")))
        assert.deepStrictEqual(
          kept.map((one) => one.size),
          [{ cols: 100, rows: 30 }]
        )
      })
    )
  )

  it.live("listing by owner shows only that owner's terminals", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        yield* startShell
        yield* terminals.start({ owner: lead, size })
        const leads = yield* terminals.list(Option.some(lead))
        const everyone = yield* terminals.list(Option.none())

        assert.deepStrictEqual(
          leads.map((one) => one.node),
          ["storm-lead-terminal-2"]
        )
        assert.strictEqual(everyone.length, 2)
      })
    )
  )

  it.live("output that keeps arriving after the program exits is all recorded before it is shown exited", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminal = yield* run([
          "sh",
          "-c",
          "trap '' HUP; (for tick in 1 2 3; do sleep 0.6; echo tick$tick; done) & exit 0"
        ])

        const terminals = yield* Terminals
        const chunks = yield* collect(terminals.attach(terminal.id))

        assert.isTrue(contains(allBytes(chunks), encoder.encode("tick3")))
        assert.strictEqual(chunks.at(-1)?._tag, "Exited")
      })
    )
  )

  it.live("scrollback is mirrored to disk and stays bounded", () =>
    withKeeper(
      Effect.fnUntraced(function* (directory: string) {
        const terminals = yield* Terminals
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const terminal = yield* run(["seq", "1", "100000"])

        yield* collect(terminals.attach(terminal.id))
        const onDisk = yield* fs.readFile(path.join(directory, `${terminal.id}.log`))
        const kept = encoder.encode((yield* terminals.read(terminal.id, scrollbackLimit)).text)

        assert.isAtMost(onDisk.length, scrollbackLimit * 2)
        assert.deepStrictEqual(onDisk.slice(onDisk.length - kept.length), kept)
        assert.isTrue(contains(kept, encoder.encode("100000\r\n")))
      })
    )
  )

  it.live("a command that cannot start is refused with the reason", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const missing = yield* Effect.flip(run(["storm-no-such-program"]))
        const empty = yield* Effect.flip(run([]))

        assert.deepStrictEqual(
          [missing._tag, "owner" in missing ? missing.owner : undefined],
          ["TerminalStartFailed", worker]
        )
        assert.include(missing.message, "storm-no-such-program")
        assert.strictEqual(empty.message, "There is no command to run.")
      })
    )
  )

  it.live("an unknown terminal is refused by name", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        const id = yield* Schema.decodeEffect(TerminalId)("01900000-0000-7000-8000-000000000000")
        const stopped = yield* Effect.flip(terminals.stop(id))
        const attached = yield* Effect.flip(Stream.runDrain(terminals.attach(id)))

        assert.deepStrictEqual([stopped._tag, attached._tag], ["TerminalNotFound", "TerminalNotFound"])
        assert.include(stopped.message, id)
      })
    )
  )

  it.live(
    "a terminal still running when its keeper closes comes back in its folder under the same id, earlier screen first",
    () =>
      withRestarts(
        Effect.fnUntraced(function* (directory, keeper) {
          const before = yield* keeper(
            Effect.gen(function* () {
              const terminal = yield* startIn(directory, undefined)
              yield* type(terminal.id, "echo before-$((1 + 1))")
              yield* attachUntil(terminal.id, "before-2")

              return terminal
            })
          )

          const after = yield* keeper(
            Effect.gen(function* () {
              const restored = yield* TerminalKeeper.restore(directory)
              const listed = yield* Terminals.use((terminals) => terminals.list(Option.none()))
              const replayed = yield* attachUntil(before.id, Restore.restoredNote)
              yield* type(before.id, "pwd; echo after-$((2 + 1))")
              const live = yield* attachUntil(before.id, "after-3")

              return { restored, listed, replayed: decoder.decode(replayed), live: decoder.decode(live) }
            })
          )

          assert.strictEqual(after.restored, 1)
          assert.deepStrictEqual(
            after.listed.map((terminal) => [terminal.id, terminal.node, terminal.cwd]),
            [[before.id, before.node, directory]]
          )
          assert.include(after.replayed, "before-2")
          assert.include(after.live, `${directory}\r\n`)
        })
      )
  )

  it.live("a terminal that exited or was stopped stays down after a restart", () =>
    withRestarts(
      Effect.fnUntraced(function* (directory, keeper) {
        yield* keeper(
          Effect.gen(function* () {
            const finished = yield* startIn(directory, ["true"])
            yield* Terminals.use((terminals) => collect(terminals.attach(finished.id)))
            const stopped = yield* startIn(directory, undefined)
            yield* Terminals.use((terminals) => terminals.stop(stopped.id))
          })
        )
        const restored = yield* keeper(TerminalKeeper.restore(directory))

        assert.strictEqual(restored, 0)
      })
    )
  )

  it.live("a restored program that exits at once shows its exit and is never retried", () =>
    withRestarts(
      Effect.fnUntraced(function* (directory, keeper) {
        const fs = yield* FileSystem.FileSystem
        const marker = `${directory}/marker`
        yield* fs.writeFileString(marker, "")
        const program = yield* keeper(startIn(directory, ["sh", "-c", "test -e marker && exec sleep 600"]))
        yield* fs.remove(marker)

        const shown = yield* keeper(
          TerminalKeeper.restore(directory).pipe(
            Effect.andThen(Terminals.use((terminals) => collect(terminals.attach(program.id))))
          )
        )

        const retried = yield* keeper(TerminalKeeper.restore(directory))

        assert.deepStrictEqual(shown.at(-1), { _tag: "Exited", code: 1 })
        assert.strictEqual(retried, 0)
      })
    )
  )

  it.live("a shell comes back in the folder it was last in, not the one it started in", () =>
    withRestarts(
      Effect.fnUntraced(function* (directory, keeper) {
        const fs = yield* FileSystem.FileSystem
        const moved = `${directory}/moved`
        yield* fs.makeDirectory(moved)

        const before = yield* keeper(
          Effect.gen(function* () {
            const terminal = yield* startIn(directory, undefined)
            yield* type(terminal.id, "cd moved && echo cd-$((1 + 1))")
            yield* attachUntil(terminal.id, "cd-2")
            yield* fs.readFileString(`${directory}/${terminal.id}.json`).pipe(
              Effect.filterOrFail((text) => text.includes(moved)),
              Effect.retry(Schedule.max([Schedule.spaced("50 millis"), Schedule.during("5 seconds")]))
            )

            return terminal
          })
        )

        const after = yield* keeper(
          Effect.gen(function* () {
            yield* TerminalKeeper.restore(directory)
            yield* type(before.id, "pwd; echo here-$((2 + 1))")

            const seen = yield* attachUntil(before.id, "here-3")

            return decoder.decode(seen)
          })
        )

        assert.include(after, `${moved}\r\n`)
      })
    )
  )

  it.live("a shell that stays in its folder never has its record rewritten by the folder sample", () =>
    withKeeper(
      Effect.fnUntraced(function* (directory) {
        const fs = yield* FileSystem.FileSystem
        const terminal = yield* startIn(directory, undefined)
        const record = `${directory}/${terminal.id}.json`
        yield* attachUntil(terminal.id, "$ ")
        const modified = fs.stat(record).pipe(Effect.map((info) => Option.map(info.mtime, (at) => at.getTime())))
        const before = yield* modified
        yield* Effect.sleep("1 second")
        const after = yield* modified

        assert.deepStrictEqual(after, before)
      })
    )
  )

  it.live("without /proc the folder is never sampled, and the shell keeps answering", () =>
    scrollbackDirectory.pipe(
      Effect.flatMap((directory) =>
        Effect.gen(function* () {
          const fs = yield* FileSystem.FileSystem
          const moved = `${directory}/moved`
          yield* fs.makeDirectory(moved)
          const terminal = yield* startIn(directory, undefined)
          yield* type(terminal.id, "cd moved && echo cd-$((1 + 1))")
          yield* attachUntil(terminal.id, "cd-2")
          yield* Effect.sleep("1 second")
          yield* type(terminal.id, "echo still-$((2 + 2))")
          yield* attachUntil(terminal.id, "still-4")
          const record = yield* fs.readFileString(`${directory}/${terminal.id}.json`)

          assert.notInclude(record, moved)
        }).pipe(Effect.provide(Layer.provideMerge(Layer.unwrap(keeperOn(directory, withoutProc)), withoutProc)))
      ),
      Effect.scoped,
      Effect.provide(BunServices.layer)
    )
  )
})

class Dropped extends Schema.TaggedError<Dropped, { readonly brand: unique symbol }>()("Dropped", {}) {}

const droppedBefore = () => Effect.fail(new Dropped())

const echoesOneLine = ["sh", "-c", String.raw`IFS= read -r line; printf '<%s>\n' "$line"`]

const lineEchoed = (seen: Uint8Array) => /<([^>\n]*)>\r?\n/.exec(decoder.decode(seen))?.[1]

const typedSlowly = (parts: ReadonlyArray<string>) =>
  Stream.fromIterable(parts).pipe(
    Stream.map((part) => encoder.encode(part)),
    Stream.tap(() => Effect.sleep("80 millis"))
  )

const typedInOrder = Effect.fnUntraced(function* (
  typed: Stream.Stream<Uint8Array>,
  write: (
    bytes: Uint8Array,
    order: InputOrder
  ) => Effect.Effect<void, Dropped | TerminalNotFound | TerminalExited | InputOutOfOrder>
) {
  const writer = yield* generateId(InputWriter).pipe(Effect.provide(SecureRandom.layerWebCrypto))
  yield* Typing.sentInOrder({ writer, typed, write, retrying: Schedule.spaced("10 millis") }).pipe(Effect.forkScoped)
})

const passed = (terminals: typeof Terminals.Service, terminal: TerminalId) => (bytes: Uint8Array, order: InputOrder) =>
  terminals.writeInOrder(terminal, bytes, order)

const landedThenDropped =
  (terminals: typeof Terminals.Service, terminal: TerminalId) => (bytes: Uint8Array, order: InputOrder) =>
    Effect.andThen(terminals.writeInOrder(terminal, bytes, order), Effect.fail(new Dropped()))

const failingTheMiddle = Effect.fnUntraced(function* (terminal: TerminalId) {
  const terminals = yield* Terminals
  const tries = yield* Ref.make(0)
  const faults = [landedThenDropped(terminals, terminal), droppedBefore]

  const write = (bytes: Uint8Array, order: InputOrder) =>
    order.seq === 1
      ? Effect.flatMap(
          Ref.getAndUpdate(tries, (n) => n + 1),
          (n) => (faults[n] ?? passed(terminals, terminal))(bytes, order)
        )
      : passed(terminals, terminal)(bytes, order)

  return { tries, write }
})

const countingWrites = Effect.fnUntraced(function* (terminal: TerminalId) {
  const terminals = yield* Terminals
  const writes = yield* Ref.make(0)
  const inFlight = yield* Ref.make(0)
  const most = yield* Ref.make(0)

  const write = Effect.fnUntraced(function* (bytes: Uint8Array, order: InputOrder) {
    const now = yield* Ref.updateAndGet(inFlight, (n) => n + 1)
    yield* Ref.update(most, (seen) => Math.max(seen, now))
    yield* Ref.update(writes, (n) => n + 1)
    yield* Effect.sleep("30 millis")
    yield* terminals.writeInOrder(terminal, bytes, order)
    yield* Ref.update(inFlight, (n) => n - 1)
  })

  return { writes, most, write }
})

describe("typing into a terminal in order", () => {
  it.live(
    "a chunk that fails in the middle of a line, once after it landed and once before, reaches the shell once",
    () =>
      withKeeper(() =>
        Effect.gen(function* () {
          const terminal = yield* run(echoesOneLine)
          const { tries, write } = yield* failingTheMiddle(terminal.id)
          yield* typedInOrder(typedSlowly(["hello ", "middle ", "world\n"]), write)
          const seen = yield* attachUntil(terminal.id, ">")
          const triesOfTheMiddle = yield* Ref.get(tries)

          assert.strictEqual(lineEchoed(seen), "hello middle world")
          assert.isAtLeast(triesOfTheMiddle, 3)
        }).pipe(Effect.scoped)
      )
  )

  it.live("a long line typed quickly arrives intact in a few writes, one in flight at a time", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminal = yield* run(echoesOneLine)
        const line = Array.from({ length: 300 }, (_, index) => String.fromCharCode(97 + (index % 26))).join("")
        const { writes, most, write } = yield* countingWrites(terminal.id)
        const keys = Stream.fromIterable([...line.split(""), "\n"]).pipe(Stream.map((key) => encoder.encode(key)))
        yield* typedInOrder(keys, write)
        const seen = yield* attachUntil(terminal.id, ">")
        const writeCount = yield* Ref.get(writes)
        const mostInFlight = yield* Ref.get(most)

        assert.strictEqual(lineEchoed(seen), line)
        assert.isAtMost(writeCount, 10)
        assert.strictEqual(mostInFlight, 1)
      }).pipe(Effect.scoped)
    )
  )

  it.live("the keeper answers a repeated chunk as done without typing it, and refuses one past the next", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const terminals = yield* Terminals
        const terminal = yield* run(echoesOneLine)
        const writer = yield* generateId(InputWriter).pipe(Effect.provide(SecureRandom.layerWebCrypto))

        const chunk = (text: string, seq: number) =>
          terminals.writeInOrder(terminal.id, encoder.encode(text), { writer, seq: InputSeq.make(seq) })

        yield* chunk("ab", 0)
        yield* chunk("ab", 0)
        const gap = yield* Effect.flip(chunk("zz", 2))
        yield* chunk("c\n", 1)
        const seen = yield* attachUntil(terminal.id, ">")

        assert.deepStrictEqual(
          Predicate.isTagged(gap, "InputOutOfOrder") ? Option.some(gap.expected) : Option.none(),
          Option.some(1)
        )
        assert.strictEqual(lineEchoed(seen), "abc")
      })
    )
  )
})
