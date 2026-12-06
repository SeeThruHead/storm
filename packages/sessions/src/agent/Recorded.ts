import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { Array as Arr, Effect, Layer, Option, Ref, Stream } from "effect"
import { ClaudeCode, type HarnessEvent, HarnessFailed, type Opening, decode } from "./ClaudeCode.ts"

export type Recording = ReadonlyArray<ReadonlyArray<unknown>>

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

const runTool = (client: Client, prefix: string) => (event: HarnessEvent) => {
  if (event._tag !== "Called") return Effect.void
  if (!event.tool.startsWith(prefix)) return Effect.void

  return Effect.tryPromise({
    try: () => client.callTool({ name: event.tool.slice(prefix.length), arguments: event.input }),
    catch: failed
  })
}

const replay = (client: Client, prefix: string, turn: ReadonlyArray<unknown>) =>
  Stream.fromIterable(turn).pipe(
    Stream.mapEffect(decode),
    Stream.flatMap(Stream.fromIterable),
    Stream.tap(runTool(client, prefix))
  )

export const make = Effect.fn("Recorded.make")(function* (recording: Recording) {
  const openings = yield* Ref.make<ReadonlyArray<Opening>>([])

  const open = (opening: Opening) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const client = yield* connect(opening)

        yield* Ref.update(openings, (all) => [...all, opening])

        return opening.prompts.pipe(
          Stream.zipWithIndex,
          Stream.flatMap(([, turn]) =>
            replay(
              client,
              toolPrefix(opening),
              Option.getOrElse(Arr.get(recording, turn), () => [])
            )
          )
        )
      })
    )

  return { openings, layer: Layer.succeed(ClaudeCode, ClaudeCode.of({ open })) }
})
