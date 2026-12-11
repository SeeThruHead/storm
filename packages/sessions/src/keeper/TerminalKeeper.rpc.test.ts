import { TerminalChunk } from "../Terminal.ts"
import { ActionKeys } from "@storm/framework/Once.ts"
import { BunServices } from "@effect/platform-bun"
import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Bytes, Config, Effect, FileSystem, Layer, Option, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TerminalActions } from "../TerminalActions.ts"
import { handlers } from "../TerminalHandlers.ts"
import * as TerminalKeeper from "./TerminalKeeper.ts"

const encoder = new TextEncoder()

const keeper = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const directory = yield* fs.makeTempDirectoryScoped()
    const path = yield* Config.String("PATH")

    return TerminalKeeper.layer({
      directory,
      scrollbackLimit: 64 * 1024,
      env: { PATH: path, TERM: "xterm-256color", PS1: "$ " },
      shell: ["bash", "--norc", "--noprofile", "-i"],
      home: "/"
    })
  })
).pipe(Layer.provide(Layer.mergeAll(BunServices.layer, SecureRandom.layerWebCrypto)))

const served = serve(TerminalActions, handlers.pipe(Layer.provide([keeper, ActionKeys.memory])))

const contains = (haystack: Uint8Array, needle: Uint8Array) => Buffer.from(haystack).includes(Buffer.from(needle))

const bytesOf = (chunk: TerminalChunk) => (TerminalChunk.isAnyOf(["Exited"])(chunk) ? new Uint8Array(0) : chunk.bytes)

const untilSeen = <E>(chunks: Stream.Stream<TerminalChunk, E>, needle: Uint8Array) =>
  chunks.pipe(
    Stream.mapAccum(
      () => new Uint8Array(0),
      (seen, chunk) => {
        const next = Bytes.concat([seen, bytesOf(chunk)])

        return [next, [next]]
      }
    ),
    Stream.takeUntil((seen) => contains(seen, needle)),
    Stream.runLast,
    Effect.map(Option.getOrElse(() => new Uint8Array(0))),
    Effect.timeout("10 seconds")
  )

layer(served, { excludeTestServices: true })("the terminal keeper over HTTP", (it) => {
  it.effect("a browser's bytes survive the wire, and a reattach replays them before anything new", () =>
    Effect.gen(function* () {
      const terminals = yield* client(TerminalActions)
      const started = yield* terminals.StartTerminal({ owner: NodeName.make("shane"), size: { cols: 80, rows: 24 } })
      const id = started.id
      const marker = Bytes.concat([encoder.encode("BEGIN"), Uint8Array.of(1, 0xff), encoder.encode("END")])

      yield* terminals.WriteTerminal({ id, bytes: encoder.encode(String.raw`printf 'BEGIN\001\377END\n'` + "\n") })
      const live = yield* untilSeen(terminals.AttachTerminal({ id }), marker)
      const replay = yield* terminals.AttachTerminal({ id }).pipe(Stream.runHead, Effect.map(Option.getOrThrow))
      const recent = yield* terminals.ReadTerminal({ id })
      yield* terminals.StopTerminal({ id })
      const remaining = yield* terminals.ListTerminals({})

      assert.isTrue(contains(live, marker))
      assert.strictEqual(replay._tag, "Scrollback")
      assert.isTrue(contains(bytesOf(replay), marker))
      assert.include(recent.text, "BEGIN")
      assert.deepStrictEqual(remaining, [])
    })
  )
})
