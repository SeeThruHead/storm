import { ActionKeys } from "@storm/framework/Once.ts"
import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { ActionKey, NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { TerminalActions } from "./TerminalActions.ts"
import { handlers } from "./TerminalHandlers.ts"
import * as Fake from "./TerminalsFake.ts"

const served = serve(
  TerminalActions,
  handlers.pipe(Layer.provide([Fake.layer, ActionKeys.memory]), Layer.provide(SecureRandom.layerWebCrypto))
)

layer(served)("Terminals over HTTP", (it) => {
  it.effect("answers every action from the fake, bytes included", () =>
    Effect.gen(function* () {
      const terminals = yield* client(TerminalActions)
      const owner = NodeName.make("storm-pm")
      const started = yield* terminals.StartTerminal({ owner, size: { cols: 80, rows: 24 }, title: "notes" })
      const id = started.id
      yield* terminals.WriteTerminal({ id, bytes: new TextEncoder().encode("ls") })
      yield* terminals.ResizeTerminal({ id, size: { cols: 100, rows: 30 } })
      const owned = yield* terminals.ListTerminals({ owner })
      const recent = yield* terminals.ReadTerminal({ id })
      yield* terminals.StopTerminal({ id })
      const attached = yield* Stream.runCollect(terminals.AttachTerminal({ id }))
      const refused = yield* Effect.flip(terminals.WriteTerminal({ id, bytes: new Uint8Array([1]) }))

      assert.strictEqual(started.title, "notes")
      assert.deepStrictEqual(
        owned.map((terminal) => terminal.size),
        [{ cols: 100, rows: 30 }]
      )
      assert.strictEqual(recent.text, "storm-pm@fake $ ls")
      assert.deepStrictEqual(
        Array.from(attached, (chunk) => chunk._tag),
        ["Scrollback", "Exited"]
      )
      assert.strictEqual(refused._tag, "TerminalExited")
    })
  )
})

layer(served)("Terminals over HTTP, started with a key", (it) => {
  it.effect("a start retried with its key starts one terminal, and the retry answers with it", () =>
    Effect.gen(function* () {
      const terminals = yield* client(TerminalActions)
      const owner = NodeName.make("storm-lead")
      const before = yield* terminals.ListTerminals({ owner })

      const request = {
        owner,
        size: { cols: 80, rows: 24 },
        title: "retried",
        key: ActionKey.make("019ad3a0-0000-7000-8000-0000000000d1")
      }

      const [first, again] = yield* Effect.all([terminals.StartTerminal(request), terminals.StartTerminal(request)])
      const after = yield* terminals.ListTerminals({ owner })

      assert.deepStrictEqual(again, first)
      assert.strictEqual(after.length, before.length + 1)
    })
  )
})
