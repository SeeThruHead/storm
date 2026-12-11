import * as Fake from "@storm/framework/Fake.ts"
import { NodeName, TerminalId, generateId } from "@storm/kernel/Ids.ts"
import type { NodeName as NodeNameType, TerminalId as TerminalIdType } from "@storm/kernel/Ids.ts"
import { Duration, Effect, Layer, Option, Schema, Stream, SubscriptionRef, SynchronizedRef } from "effect"
import { SecureRandom } from "effect/crypto"
import {
  Terminal,
  TerminalChunk,
  TerminalExited,
  TerminalNotFound,
  TerminalStartFailed,
  TerminalState,
  lastBytes,
  stripAnsi
} from "./Terminal.ts"
import type { InputOrder as TerminalInputOrder, TerminalSize } from "./Terminal.ts"
import * as InputOrder from "./InputOrder.ts"
import { Terminals } from "./Terminals.ts"
import type { StartRequest } from "./Terminals.ts"

type Kept = {
  readonly terminal: Terminal
  readonly output: ReadonlyArray<Uint8Array>
}

type Seen = {
  readonly bytes: number
  readonly exited: boolean
}

export const devServerUp = Duration.seconds(13)

export const stoppedCode = 143

const text = new TextEncoder()
const decoder = new TextDecoder()

const shell = ["bash"]
const home = "/home/sth"

const fixtures: ReadonlyArray<StartRequest & { readonly node: string; readonly prompt: string }> = [
  {
    node: "storm-worker-3-dev",
    owner: NodeName.make("storm-worker-3"),
    command: ["bun", "run", "--cwd", "apps/storm", "dev"],
    cwd: "/home/sth/code/storm",
    size: { cols: 120, rows: 32 },
    title: "dev server",
    prompt: "\u001b[32mstorm-worker-3@sthdev\u001b[0m $ bun run --cwd apps/storm dev\r\n"
  },
  {
    node: "storm-lead-shell",
    owner: NodeName.make("storm-lead"),
    cwd: "/home/sth/code/storm",
    size: { cols: 100, rows: 30 },
    title: "shell",
    prompt: "\u001b[32mstorm-lead@sthdev\u001b[0m $ "
  }
]

const terminalOf = Effect.fnUntraced(function* (node: string, request: StartRequest) {
  const id = request.id ?? (yield* generateId(TerminalId))
  const command = request.command ?? shell

  return yield* Schema.decodeEffect(Terminal)({
    id,
    node,
    owner: request.owner,
    title: request.title ?? command.join(" "),
    cwd: request.cwd ?? home,
    command,
    size: request.size,
    state: TerminalState.cases.Running.make({})
  }).pipe(Effect.orDie)
})

const isExited = TerminalState.isAnyOf(["Exited"])

const whole = (output: ReadonlyArray<Uint8Array>): Uint8Array => lastBytes(output, Number.MAX_SAFE_INTEGER)

const sizeOf = (output: ReadonlyArray<Uint8Array>): number => output.reduce((total, chunk) => total + chunk.length, 0)

const chunksSince = (seen: Seen, kept: Kept): readonly [Seen, ReadonlyArray<TerminalChunk>] => {
  const fresh = lastBytes(kept.output, sizeOf(kept.output) - seen.bytes)

  const output: ReadonlyArray<TerminalChunk> =
    fresh.length > 0 ? [TerminalChunk.cases.Output.make({ bytes: fresh })] : []

  const state = kept.terminal.state
  const exit: ReadonlyArray<TerminalChunk> = [state].filter(isExited).filter(() => !seen.exited)

  return [{ bytes: sizeOf(kept.output), exited: isExited(state) }, [...output, ...exit]]
}

export const layer = Layer.effect(
  Terminals,
  Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom

    const first = yield* Effect.forEach(fixtures, (fixture) =>
      Effect.map(terminalOf(fixture.node, fixture), (terminal): Kept => ({
        terminal,
        output: [text.encode(fixture.prompt)]
      }))
    )

    const inputs = yield* SynchronizedRef.make(InputOrder.nobodyYet)

    const kept = yield* SubscriptionRef.make<Readonly<Record<string, Kept>>>(
      Object.fromEntries(first.map((entry) => [entry.terminal.id, entry]))
    )

    const find = Effect.fnUntraced(function* (id: TerminalIdType) {
      const all = yield* SubscriptionRef.get(kept)

      return yield* Effect.mapError(
        Effect.fromNullishOr(all[id]),
        () => new TerminalNotFound({ terminal: id, message: `There is no terminal ${id}.` })
      )
    })

    const change = (id: TerminalIdType, edit: (entry: Kept) => Kept) =>
      Effect.andThen(
        find(id),
        SubscriptionRef.update(kept, (all) =>
          Option.match(Option.fromNullishOr(all[id]), {
            onNone: () => all,
            onSome: (entry) => ({ ...all, [id]: edit(entry) })
          })
        )
      )

    const append =
      (bytes: Uint8Array) =>
      (entry: Kept): Kept => ({ ...entry, output: [...entry.output, bytes] })

    const devServer = first[0]?.terminal.id ?? (yield* Effect.die("no dev server terminal"))

    yield* Fake.play([
      Fake.step(
        devServerUp,
        change(devServer, append(text.encode("\r\n  \u001b[1mVITE\u001b[0m ready on :5173\r\n"))).pipe(Effect.orDie)
      )
    ])

    const start = Effect.fn("Terminals.start")(function* (request: StartRequest) {
      if (request.command?.length === 0) {
        return yield* new TerminalStartFailed({ owner: request.owner, message: "There is no command to run." })
      }

      const all = yield* SubscriptionRef.get(kept)

      if (request.id !== undefined && request.id in all) {
        return yield* new TerminalStartFailed({
          owner: request.owner,
          message: "A terminal with that id is already running."
        })
      }

      const node = `${request.owner}-terminal-${Object.keys(all).length + 1}`
      const terminal = yield* Effect.provideService(terminalOf(node, request), SecureRandom.SecureRandom, random)
      yield* SubscriptionRef.update(kept, (current) => ({
        ...current,
        [terminal.id]: { terminal, output: [text.encode(`${request.owner}@fake $ `)] }
      }))

      return terminal
    })

    const running = Effect.fnUntraced(function* (id: TerminalIdType) {
      const entry = yield* find(id)

      if (!isExited(entry.terminal.state)) return

      return yield* new TerminalExited({
        terminal: id,
        code: entry.terminal.state.code,
        message: `Terminal ${id} has exited.`
      })
    })

    const write = Effect.fn("Terminals.write")(function* (id: TerminalIdType, bytes: Uint8Array) {
      yield* running(id)
      yield* change(id, append(bytes))
    })

    const writeInOrder = Effect.fn("Terminals.writeInOrder")(function* (
      id: TerminalIdType,
      bytes: Uint8Array,
      order: TerminalInputOrder
    ) {
      yield* running(id)
      yield* InputOrder.appliedInOrder(inputs, id, order, change(id, append(bytes)))
    })

    const resize = Effect.fn("Terminals.resize")(function* (id: TerminalIdType, size: TerminalSize) {
      yield* change(id, (entry) => ({ ...entry, terminal: { ...entry.terminal, size } }))
    })

    const stop = Effect.fn("Terminals.stop")(function* (id: TerminalIdType) {
      yield* change(id, (entry) =>
        isExited(entry.terminal.state)
          ? entry
          : { ...entry, terminal: { ...entry.terminal, state: TerminalState.cases.Exited.make({ code: stoppedCode }) } }
      )
    })

    const read = Effect.fn("Terminals.read")(function* (id: TerminalIdType, maxBytes: number) {
      const entry = yield* find(id)

      return { text: stripAnsi(decoder.decode(lastBytes(entry.output, maxBytes))) }
    })

    const attach = (id: TerminalIdType) =>
      Stream.unwrap(
        Effect.map(find(id), (entry) => {
          const scrollback = TerminalChunk.cases.Scrollback.make({ bytes: whole(entry.output) })
          const since: Seen = { bytes: sizeOf(entry.output), exited: false }

          const live = SubscriptionRef.changes(kept).pipe(
            Stream.map((all) => all[id] ?? entry),
            Stream.mapAccum(() => since, chunksSince)
          )

          return Stream.concat(Stream.make(scrollback), live).pipe(Stream.takeUntil(TerminalChunk.isAnyOf(["Exited"])))
        })
      )

    const list = Effect.fn("Terminals.list")(function* (owner: Option.Option<NodeNameType>) {
      const all = yield* SubscriptionRef.get(kept)
      const terminals = Object.values(all).map((entry) => entry.terminal)

      return Option.match(owner, {
        onNone: () => terminals,
        onSome: (name) => terminals.filter((terminal) => terminal.owner === name)
      })
    })

    return Terminals.of({ start, list, attach, write, writeInOrder, resize, stop, read })
  })
)
