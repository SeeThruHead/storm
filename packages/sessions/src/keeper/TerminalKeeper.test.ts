import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { Bytes, Config, Effect, FileSystem, Layer, Option, Path, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { FetchHttpClient, HttpClient } from "effect/http"
import { type Command, ExitCode, type TerminalChunk, TerminalId } from "./Terminal.ts"
import { TerminalKeeper } from "./TerminalKeeper.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder()

const scrollbackLimit = 64 * 1024
const shell: Command = ["bash", "--norc", "--noprofile", "-i"]
const size = { cols: 120, rows: 40 }
const home = "/"

class ProcessGone extends Schema.TaggedError<ProcessGone, { readonly brand: unique symbol }>()("ProcessGone", {
  pid: Schema.Int
}) {}

const keeperIn = Effect.fnUntraced(function* (directory: string) {
  const path = yield* Config.String("PATH")
  const env = { PATH: path, TERM: "xterm-256color", PS1: "$ " }

  return TerminalKeeper.layer({ directory, scrollbackLimit, env }).pipe(
    Layer.provide(Layer.mergeAll(BunServices.layer, SecureRandom.layerWebCrypto))
  )
})

const scrollbackDirectory = FileSystem.FileSystem.use((fs) => fs.makeTempDirectoryScoped())

const withKeeper = <A, E>(body: (directory: string) => Effect.Effect<A, E, TerminalKeeper | BunServices.BunServices>) =>
  scrollbackDirectory.pipe(
    Effect.flatMap((directory) =>
      keeperIn(directory).pipe(Effect.flatMap((keeper) => body(directory).pipe(Effect.provide(keeper))))
    ),
    Effect.scoped,
    Effect.provide(BunServices.layer)
  )

const contains = (haystack: Uint8Array, needle: Uint8Array) => Buffer.from(haystack).includes(Buffer.from(needle))

const bytesOf = (chunk: TerminalChunk) => (chunk._tag === "Exited" ? new Uint8Array(0) : chunk.bytes)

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
  TerminalKeeper.use((keeper) => keeper.write(id, encoder.encode(`${line}\n`)))

const attachUntil = (id: TerminalId, needle: string) =>
  TerminalKeeper.use((keeper) => readUntil(keeper.attach(id), needle))

const startShell = TerminalKeeper.use((keeper) => keeper.start({ command: shell, cwd: home, size }))

const isAlive = (pid: number) =>
  Effect.try({ try: () => process.kill(pid, 0), catch: () => new ProcessGone({ pid }) }).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false)
  )

const numberAfter = (label: string, seen: Uint8Array) =>
  Number(new RegExp(`${label}=(\\d+)`).exec(decoder.decode(seen))?.[1])

const fetchText = (url: string) =>
  HttpClient.get(url).pipe(
    Effect.flatMap((response) => response.text),
    Effect.provide(FetchHttpClient.layer)
  )

const firstChunk = (id: TerminalId) =>
  TerminalKeeper.use((keeper) => keeper.attach(id).pipe(Stream.runHead, Effect.map(Option.getOrThrow)))

const serveScript =
  "const s = Bun.serve({ port: 0, fetch: () => new Response('alive') }); console.log('PORT=' + s.port)"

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
        const keeper = yield* TerminalKeeper
        const terminal = yield* keeper.start({ command: ["bun", "-e", serveScript], cwd: home, size })
        const seen = yield* attachUntil(terminal.id, "\n")
        const url = `http://127.0.0.1:${numberAfter("PORT", seen)}/`

        const detached = yield* fetchText(url)
        yield* firstChunk(terminal.id)
        const reattached = yield* fetchText(url)
        const running = yield* isAlive(terminal.pid)

        assert.deepStrictEqual([detached, reattached, running], ["alive", "alive", true])
      })
    )
  )

  it.live("closing the keeper's scope leaves no process behind, background jobs included", () =>
    Effect.gen(function* () {
      const pids = yield* withKeeper(() =>
        Effect.gen(function* () {
          const terminal = yield* startShell

          yield* type(terminal.id, "sleep 1000 & echo BG=$! ready-$((40 + 2))")
          const seen = yield* attachUntil(terminal.id, "ready-42")

          return [terminal.pid, numberAfter("BG", seen)]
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
        const keeper = yield* TerminalKeeper
        const terminal = yield* startShell

        yield* attachUntil(terminal.id, "$ ")
        yield* keeper.stop(terminal.id)
        const running = yield* isAlive(terminal.pid)
        const kept = yield* keeper.list
        const refused = yield* Effect.flip(keeper.write(terminal.id, encoder.encode("x")))

        assert.isFalse(running)
        assert.deepStrictEqual(kept, [])
        assert.strictEqual(refused._tag, "TerminalNotFound")
      })
    )
  )

  it.live("a program that exits ends every attached stream with its exit code and refuses input", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const keeper = yield* TerminalKeeper
        const terminal = yield* keeper.start({ command: ["sh", "-c", "printf done; exit 3"], cwd: home, size })
        const chunks = yield* collect(keeper.attach(terminal.id))
        const replay = yield* collect(keeper.attach(terminal.id))
        const refused = yield* Effect.flip(keeper.write(terminal.id, encoder.encode("x")))

        assert.deepStrictEqual(chunks.at(-1), { _tag: "Exited", code: ExitCode.make(3) })
        assert.strictEqual(decoder.decode(allBytes(chunks)), "done")
        assert.deepStrictEqual(
          replay.map((chunk) => chunk._tag),
          ["Scrollback", "Exited"]
        )
        assert.strictEqual(refused._tag, "TerminalExited")
      })
    )
  )

  it.live("live chunks arrive in order and match the scrollback", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const keeper = yield* TerminalKeeper
        const terminal = yield* keeper.start({ command: ["seq", "1", "5000"], cwd: home, size })
        const chunks = yield* collect(keeper.attach(terminal.id))
        const streamed = allBytes(chunks)
        const kept = yield* keeper.recent(terminal.id, scrollbackLimit)
        const expected = Array.from({ length: 5000 }, (_, index) => `${index + 1}\r\n`).join("")

        assert.strictEqual(decoder.decode(streamed), expected)
        assert.deepStrictEqual(kept, streamed)
      })
    )
  )

  it.live("resizing changes what the program sees", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const keeper = yield* TerminalKeeper
        const terminal = yield* startShell

        yield* keeper.resize(terminal.id, { cols: 100, rows: 30 })
        yield* type(terminal.id, "stty size")
        const seen = yield* attachUntil(terminal.id, "30 100")
        const kept = yield* keeper.list

        assert.isTrue(contains(seen, encoder.encode("30 100")))
        assert.deepStrictEqual(
          kept.map((one) => one.size),
          [{ cols: 100, rows: 30 }]
        )
      })
    )
  )

  it.live("scrollback is mirrored to disk and stays bounded", () =>
    withKeeper(
      Effect.fnUntraced(function* (directory: string) {
        const keeper = yield* TerminalKeeper
        const fs = yield* FileSystem.FileSystem
        const path = yield* Path.Path
        const terminal = yield* keeper.start({ command: ["seq", "1", "100000"], cwd: home, size })

        yield* collect(keeper.attach(terminal.id))
        const onDisk = yield* fs.readFile(path.join(directory, `${terminal.id}.log`))
        const kept = yield* keeper.recent(terminal.id, scrollbackLimit)

        assert.isAtMost(onDisk.length, scrollbackLimit * 2)
        assert.deepStrictEqual(onDisk.slice(onDisk.length - kept.length), kept)
        assert.isTrue(contains(kept, encoder.encode("100000\r\n")))
      })
    )
  )

  it.live("an unknown terminal is refused by name", () =>
    withKeeper(() =>
      Effect.gen(function* () {
        const keeper = yield* TerminalKeeper
        const id = yield* Schema.decodeEffect(TerminalId)("01900000-0000-7000-8000-000000000000")
        const stopped = yield* Effect.flip(keeper.stop(id))
        const attached = yield* Effect.flip(Stream.runDrain(keeper.attach(id)))

        assert.deepStrictEqual([stopped._tag, attached._tag], ["TerminalNotFound", "TerminalNotFound"])
      })
    )
  )
})
