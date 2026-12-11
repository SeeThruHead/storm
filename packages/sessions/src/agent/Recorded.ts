import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { Array as Arr, Effect, Layer, Option, Ref, Stream } from "effect"
import { ClaudeCode, HarnessEvent, HarnessFailed, type Opening, decode } from "./ClaudeCode.ts"

export type Recording = ReadonlyArray<ReadonlyArray<unknown>>

export type ToolResult = {
  readonly tool: string
  readonly result: unknown
}

const failed = (error: unknown) => new HarnessFailed({ message: String(error) })

const connect = Effect.fn("Recorded.connect")(function* (opening: Opening) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: "recorded-claude", version: "1.0.0" })

  yield* Effect.tryPromise({ try: () => opening.tools.instance.connect(serverSide), catch: failed })
  yield* Effect.tryPromise({ try: () => client.connect(clientSide), catch: failed })
  yield* Effect.addFinalizer(() => Effect.tryPromise({ try: () => client.close(), catch: failed }).pipe(Effect.ignore))

  return client
})

const toolPrefix = (opening: Opening) => `mcp__${opening.tools.name}__`

const runTool =
  (client: Client, prefix: string, results: Ref.Ref<ReadonlyArray<ToolResult>>) => (event: HarnessEvent) => {
    if (!HarnessEvent.$is("Called")(event)) return Effect.void

    if (!event.tool.startsWith(prefix)) return Effect.void
    const tool = event.tool.slice(prefix.length)

    return Effect.tryPromise({
      try: () => client.callTool({ name: tool, arguments: event.input }),
      catch: failed
    }).pipe(Effect.flatMap((result) => Ref.update(results, (all) => [...all, { tool, result }])))
  }

export type TurnFor = (prompt: string, turn: number) => ReadonlyArray<unknown>

export const reflecting = Effect.fn("Recorded.reflecting")(function* (turnFor: TurnFor) {
  const openings = yield* Ref.make<ReadonlyArray<Opening>>([])
  const results = yield* Ref.make<ReadonlyArray<ToolResult>>([])

  const replay = (client: Client, prefix: string, turn: ReadonlyArray<unknown>) =>
    Stream.fromIterable(turn).pipe(
      Stream.mapEffect(decode),
      Stream.flatMap(Stream.fromIterable),
      Stream.tap(runTool(client, prefix, results))
    )

  const open = (opening: Opening) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* connect(opening)

        yield* Ref.update(openings, (all) => [...all, opening])

        return opening.prompts.pipe(
          Stream.zipWithIndex,
          Stream.flatMap(([prompt, turn]) => replay(client, toolPrefix(opening), turnFor(prompt, turn)))
        )
      })
    )

  return { openings, results, layer: Layer.succeed(ClaudeCode, ClaudeCode.of({ open })) }
})

export const make = (recording: Recording) =>
  reflecting((_, turn) => Option.getOrElse(Arr.get(recording, turn), () => []))
