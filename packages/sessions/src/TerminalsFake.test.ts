import { TerminalChunk } from "./Terminal.ts"
import { assert, describe, it } from "@effect/vitest"
import { NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Effect, Fiber, Layer, Option, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TestClock } from "effect/testing"
import { Terminals } from "./Terminals.ts"
import * as Fake from "./TerminalsFake.ts"

const fake = Fake.layer.pipe(Layer.provide(SecureRandom.layerWebCrypto))

const decoder = new TextDecoder()

const shown = (chunk: TerminalChunk): string =>
  TerminalChunk.isAnyOf(["Exited"])(chunk) ? `[exit ${chunk.code}]` : `${chunk._tag}: ${decoder.decode(chunk.bytes)}`

const terminalOf = Effect.fnUntraced(function* (owner: string) {
  const terminals = yield* Terminals
  const owned = yield* terminals.list(Option.some(NodeName.make(owner)))

  return owned[0] ?? (yield* Effect.die(`${owner} has no terminal`))
})

describe("the Terminals fake", () => {
  it.effect("lists every terminal as a graph node owned by an agent", () =>
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const all = yield* terminals.list(Option.none())

      assert.deepStrictEqual(
        all.map((terminal) => [terminal.node, terminal.owner, terminal.state._tag]),
        [
          ["storm-worker-3-dev", "storm-worker-3", "Running"],
          ["storm-lead-shell", "storm-lead", "Running"]
        ]
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("attaches with the scrollback first, then what is typed and what the program writes", () =>
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const dev = yield* terminalOf("storm-worker-3")
      const watching = yield* terminals.attach(dev.id).pipe(Stream.take(3), Stream.runCollect, Effect.forkChild)

      yield* Effect.yieldNow
      yield* terminals.write(dev.id, new TextEncoder().encode("r"))
      yield* TestClock.adjust(Fake.devServerUp)
      const chunks = yield* Fiber.join(watching)

      assert.deepStrictEqual(Array.from(chunks, shown), [
        "Scrollback: \u001b[32mstorm-worker-3@sthdev\u001b[0m $ bun run --cwd apps/storm dev\r\n",
        "Output: r",
        "Output: \r\n  \u001b[1mVITE\u001b[0m ready on :5173\r\n"
      ])
    }).pipe(Effect.provide(fake))
  )

  it.effect("ends an attach when the program stops, and refuses typing after", () =>
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const shell = yield* terminalOf("storm-lead")
      const watching = yield* terminals.attach(shell.id).pipe(Stream.runCollect, Effect.forkChild)

      yield* Effect.yieldNow
      yield* terminals.stop(shell.id)
      const chunks = yield* Fiber.join(watching)
      const refused = yield* Effect.flip(terminals.write(shell.id, new Uint8Array([1])))
      const after = yield* terminals.attach(shell.id).pipe(Stream.runCollect)

      assert.strictEqual(Array.from(chunks, shown).at(-1), `[exit ${Fake.stoppedCode}]`)
      assert.strictEqual(refused._tag, "TerminalExited")
      assert.deepStrictEqual(
        Array.from(after, (chunk) => chunk._tag),
        ["Scrollback", "Exited"]
      )
    }).pipe(Effect.provide(fake))
  )

  it.effect("starts a shell for an owner, resizes it and reads it back as plain text", () =>
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const owner = NodeName.make("research-scout")
      const started = yield* terminals.start({ owner, size: { cols: 80, rows: 24 } })
      yield* terminals.resize(started.id, { cols: 132, rows: 40 })
      yield* terminals.write(started.id, new TextEncoder().encode("\u001b[1mls\u001b[0m done"))
      const owned = yield* terminals.list(Option.some(owner))
      const recent = yield* terminals.read(started.id, 1024)
      const tail = yield* terminals.read(started.id, 4)

      assert.deepStrictEqual(started.command, ["bash"])
      assert.deepStrictEqual(owned[0]?.size, { cols: 132, rows: 40 })
      assert.strictEqual(recent.text, "research-scout@fake $ ls done")
      assert.strictEqual(tail.text, "done")
    }).pipe(Effect.provide(fake))
  )

  it.effect("refuses an empty command and a terminal it does not have", () =>
    Effect.gen(function* () {
      const terminals = yield* Terminals
      const nobody = TerminalId.make("01890000-0000-7000-8000-000000000000")

      const empty = yield* Effect.flip(
        terminals.start({ owner: NodeName.make("storm-lead"), command: [], size: { cols: 80, rows: 24 } })
      )

      const missing = yield* Effect.flip(terminals.read(nobody, 10))

      assert.strictEqual(empty._tag, "TerminalStartFailed")
      assert.strictEqual(missing._tag, "TerminalNotFound")
    }).pipe(Effect.provide(fake))
  )
})
