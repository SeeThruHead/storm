import { EntryId, type NodeName, generateId } from "@storm/kernel/Ids.ts"
import { Context, DateTime, Effect, Layer, Option, PubSub, Ref, Schema, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import type { TranscriptEntry } from "../Session.ts"
import { type Outlet, agentTools } from "./AgentTools.ts"
import { ClaudeCode, type ClaudeSessionId, type HarnessEvent } from "./ClaudeCode.ts"
import * as McpBridge from "./McpBridge.ts"

export type Letter = {
  readonly from: NodeName
  readonly text: string
}

export type AgentNode = {
  readonly name: NodeName
  readonly brief: string
  readonly mailbox: Stream.Stream<Letter>
  readonly outlets: ReadonlyArray<Outlet>
}

export class SessionLedger extends Context.Service<
  SessionLedger,
  {
    readonly get: (agent: NodeName) => Effect.Effect<Option.Option<ClaudeSessionId>>
    readonly record: (agent: NodeName, session: ClaudeSessionId) => Effect.Effect<void>
  }
>()("@storm/sessions/agent/SessionLedger") {}

export const memoryLedger = Layer.effect(
  SessionLedger,
  Effect.gen(function* () {
    const kept = yield* Ref.make<ReadonlyMap<NodeName, ClaudeSessionId>>(new Map())

    return SessionLedger.of({
      get: (agent) => Ref.get(kept).pipe(Effect.map((all) => Option.fromNullishOr(all.get(agent)))),
      record: (agent, session) => Ref.update(kept, (all) => new Map([...all, [agent, session]]))
    })
  })
)

const toolServer = "storm"

const keptEntries = 10_000

const toolPrefix = `mcp__${toolServer}__`

const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))

const stamp = Effect.gen(function* () {
  const id = yield* generateId(EntryId)
  const at = yield* DateTime.now

  return { id, at }
})

const userTurn = (letter: Letter) =>
  stamp.pipe(
    Effect.map((entry): TranscriptEntry => ({ _tag: "UserTurn", ...entry, text: `${letter.from}: ${letter.text}` }))
  )

const toolName = (tool: string) => (tool.startsWith(toolPrefix) ? tool.slice(toolPrefix.length) : tool)

const toolCall = (tool: string, input: unknown) =>
  Effect.all([stamp, encodeJson(input).pipe(Effect.orDie)]).pipe(
    Effect.map(([entry, summary]): TranscriptEntry => ({ _tag: "ToolCall", ...entry, tool: toolName(tool), summary }))
  )

const agentTurn = (text: string) =>
  stamp.pipe(Effect.map((entry): TranscriptEntry => ({ _tag: "AgentTurn", ...entry, text })))

const prompt = (letter: Letter) => `Message from ${letter.from}:\n\n${letter.text}`

export const run = Effect.fn("AgentSession.run")(function* (node: AgentNode) {
  const claude = yield* ClaudeCode
  const ledger = yield* SessionLedger
  const transcript = yield* PubSub.unbounded<TranscriptEntry>({ replay: keptEntries })
  const tools = agentTools(node.name, node.outlets)
  const server = yield* McpBridge.serve(toolServer, tools.toolkit).pipe(Effect.provide(tools.handlers))
  const resume = yield* ledger.get(node.name)
  const random = yield* SecureRandom.SecureRandom

  const publish = (entry: Effect.Effect<TranscriptEntry, never, SecureRandom.SecureRandom>) =>
    entry.pipe(Effect.flatMap((made) => PubSub.publish(transcript, made)))

  const record = Effect.fnUntraced(function* (event: HarnessEvent) {
    if (event._tag === "Started") return yield* ledger.record(node.name, event.session)
    if (event._tag === "Said") return yield* publish(agentTurn(event.text))
    if (event._tag === "Called") return yield* publish(toolCall(event.tool, event.input))
  })

  const prompts = node.mailbox.pipe(
    Stream.tap((letter) => publish(userTurn(letter))),
    Stream.map(prompt),
    Stream.provideService(SecureRandom.SecureRandom, random)
  )

  yield* claude.open({ resume, brief: node.brief, tools: server, prompts }).pipe(
    Stream.runForEach(record),
    Effect.tapError((error) => Effect.logWarning("The agent's Claude session ended with an error", error)),
    Effect.ignore,
    Effect.forkScoped
  )

  return { transcript: Stream.fromPubSub(transcript) }
})
