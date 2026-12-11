import { Human } from "@storm/sessions/agent/Human.ts"
import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { handledTools } from "@storm/sessions/agent/AgentTools.ts"
import { Terminals } from "@storm/sessions/Terminals.ts"
import { Context, Duration, Effect, Exit, Fiber, FileSystem, Layer, Option, Schedule, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import * as Keeper from "./Keeper.ts"

const agent = NodeName.make("storm-worker-keeper")

const settingsIn = (data: string): Keeper.Settings => ({
  data,
  home: data,
  shell: "/bin/bash",
  path: "/usr/local/bin:/usr/bin:/bin",
  terminals: "held"
})

const encoder = new TextEncoder()

const size = { cols: 80, rows: 24 }

const handOverWithin = "3 seconds"

const holderUp = "3 seconds"

const services = Layer.mergeAll(BunServices.layer, SecureRandom.layerWebCrypto, Human.unanswered)

const shows = (text: string) =>
  Effect.gen(function* () {
    const terminals = yield* Terminals
    const [terminal] = yield* terminals.list(Option.some(agent))

    if (terminal === undefined) return yield* Effect.fail("the agent has no terminal")
    const recent = yield* terminals.read(terminal.id, 4096)

    if (!recent.text.includes(text)) return yield* Effect.fail(`not yet: ${recent.text}`)

    return terminal
  }).pipe(Effect.retry(Schedule.spaced("100 millis")), Effect.timeout("10 seconds"))

const startedByAgent = Effect.gen(function* () {
  const tools = yield* handledTools(agent, [], () => Effect.void)
  yield* Effect.flatMap(
    tools.handle("start_terminal", { command: ["/bin/bash", "--norc"], title: "agent scratch" }),
    Stream.runDrain
  )
  const [terminal] = yield* Terminals.use((terminals) => terminals.list(Option.some(agent)))

  if (terminal === undefined) return yield* Effect.fail("start_terminal started nothing")
  yield* Effect.flatMap(
    tools.handle("write_terminal", { id: terminal.id, text: "export KEPT=agent-kept; echo ready\n" }),
    Stream.runDrain
  )

  return yield* shows("ready")
})

const readAfterRestart = Effect.gen(function* () {
  const terminals = yield* Terminals
  const [terminal] = yield* terminals.list(Option.some(agent))

  if (terminal === undefined) return yield* Effect.fail("the agent's terminal is gone")
  yield* terminals.write(terminal.id, encoder.encode("echo still-$KEPT\n"))

  return yield* shows("still-agent-kept")
})

describe("Keeper with a terminal holder", () => {
  it.live("an agent's terminal, started through its own tool, outlives the server that started it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const data = yield* fs.makeTempDirectoryScoped({ prefix: "keeper-" })
      const settings = settingsIn(data)
      yield* Effect.forkScoped(Keeper.holder(settings))
      const server = Keeper.layer(settings)

      const before = yield* Effect.scoped(startedByAgent.pipe(Effect.provide(server)))
      const after = yield* Effect.scoped(readAfterRestart.pipe(Effect.provide(server)))

      assert.strictEqual(after.id, before.id)
      assert.strictEqual(after.title, "agent scratch")
      assert.strictEqual(after.state._tag, "Running")
    }).pipe(Effect.scoped, Effect.provide(services), Effect.timeout("30 seconds"))
  )

  it.live("a newer holder takes new terminals, and the older one exits once its last terminal ends", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const data = yield* fs.makeTempDirectoryScoped({ prefix: "keeper-" })
      const settings = settingsIn(data)
      const older = yield* Effect.forkScoped(Keeper.holder(settings))
      const server = yield* Layer.build(Keeper.layer(settings))
      const terminals = Context.get(server, Terminals)
      const first = yield* terminals.start({ owner: agent, size, command: ["/bin/bash", "--norc"] })

      const newer = yield* Effect.forkScoped(Keeper.holder(settings))
      yield* Effect.sleep(handOverWithin)
      const second = yield* terminals.start({ owner: agent, size, command: ["/bin/bash", "--norc"] })
      const olderBeforeStop = older.pollUnsafe()
      yield* terminals.stop(first.id)
      const olderExit = yield* Fiber.await(older).pipe(Effect.timeout("10 seconds"))
      const left = yield* terminals.list(Option.some(agent))

      assert.isUndefined(olderBeforeStop)
      assert.isTrue(Exit.isSuccess(olderExit))
      assert.deepStrictEqual(
        left.map((terminal) => [terminal.id, terminal.state._tag]),
        [[second.id, "Running"]]
      )
      assert.isUndefined(newer.pollUnsafe())
    }).pipe(Effect.scoped, Effect.provide(services), Effect.timeout("40 seconds"))
  )

  it.live("a socket left by a crashed holder is skipped and removed, even when it looks newest", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const data = yield* fs.makeTempDirectoryScoped({ prefix: "keeper-" })
      const settings = settingsIn(data)
      yield* Effect.forkScoped(Keeper.holder(settings))
      yield* Effect.sleep(holderUp)
      const crashed = `${data}/holder/ffffffff-ffff-7fff-bfff-ffffffffffff.sock`
      yield* fs.writeFileString(crashed, "")

      const server = yield* Layer.build(Keeper.layer(settings))
      const terminals = Context.get(server, Terminals)
      const started = yield* terminals.start({ owner: agent, size, command: ["/bin/bash", "--norc"] })
      const [took, listed] = yield* Effect.timed(terminals.list(Option.some(agent)))
      const stillThere = yield* fs.exists(crashed)

      assert.deepStrictEqual(
        listed.map((terminal) => terminal.id),
        [started.id]
      )
      assert.isBelow(Duration.toMillis(took), 500)
      assert.isFalse(stillThere)
    }).pipe(Effect.scoped, Effect.provide(services), Effect.timeout("30 seconds"))
  )
})
