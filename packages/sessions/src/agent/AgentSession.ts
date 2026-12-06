import { EntryId, type NodeName, generateId } from "@storm/kernel/Ids.ts"
import {
  Cause,
  Context,
  DateTime,
  Deferred,
  Effect,
  Exit,
  Layer,
  Option,
  PubSub,
  Queue,
  Ref,
  Schema,
  Stream
} from "effect"
import { SecureRandom } from "effect/crypto"
import type { TranscriptEntry } from "../Session.ts"
import { Terminals } from "../Terminals.ts"
import { type Outlet, handledTools } from "./AgentTools.ts"
import { ClaudeCode, type ClaudeSessionId, type HarnessEvent } from "./ClaudeCode.ts"
import * as McpBridge from "./McpBridge.ts"

export const LetterId = Schema.NonEmptyString.pipe(Schema.brand("LetterId"))
export type LetterId = typeof LetterId.Type

export type Letter = {
  readonly id: LetterId
  readonly from: NodeName
  readonly text: string
}

export type AgentSpec = {
  readonly name: NodeName
  readonly brief: string
  readonly workdir?: string
  readonly outlets: Effect.Effect<ReadonlyArray<Outlet>>
  readonly outletChanges: Stream.Stream<ReadonlyArray<Outlet>>
}

export class TurnFailed extends Schema.TaggedError<TurnFailed, { readonly brand: unique symbol }>()("TurnFailed", {
  agent: Schema.String,
  message: Schema.String
}) {}

export class SessionLedger extends Context.Service<
  SessionLedger,
  {
    readonly session: (agent: NodeName) => Effect.Effect<Option.Option<ClaudeSessionId>>
    readonly recordSession: (agent: NodeName, session: ClaudeSessionId) => Effect.Effect<void>
    readonly lastLetter: (agent: NodeName) => Effect.Effect<Option.Option<LetterId>>
    readonly recordLetter: (agent: NodeName, letter: LetterId) => Effect.Effect<void>
  }
>()("@storm/sessions/agent/SessionLedger") {}

const keptMap = <V>() =>
  Ref.make<ReadonlyMap<NodeName, V>>(new Map()).pipe(
    Effect.map((kept) => ({
      get: (agent: NodeName) => Ref.get(kept).pipe(Effect.map((all) => Option.fromNullishOr(all.get(agent)))),
      set: (agent: NodeName, value: V) => Ref.update(kept, (all) => new Map([...all, [agent, value]]))
    }))
  )

export const memoryLedger = Layer.effect(
  SessionLedger,
  Effect.gen(function* () {
    const sessions = yield* keptMap<ClaudeSessionId>()
    const letters = yield* keptMap<LetterId>()

    return SessionLedger.of({
      session: sessions.get,
      recordSession: sessions.set,
      lastLetter: letters.get,
      recordLetter: letters.set
    })
  })
)

type Pending = {
  readonly letter: Letter
  readonly done: Deferred.Deferred<void, TurnFailed>
}

const toolServer = "storm"

const keptEntries = 10_000

const toolPrefix = `mcp__${toolServer}__`

const againNote = "This message is being delivered again after an interruption; you may already have acted on it."

const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))

const stamp = Effect.gen(function* () {
  const id = yield* generateId(EntryId)
  const at = yield* DateTime.now

  return { id, at }
})

const sender = (letter: Letter, again: boolean) => (again ? `${letter.from} (again)` : letter.from)

const userTurn = (letter: Letter, again: boolean) =>
  stamp.pipe(
    Effect.map((entry): TranscriptEntry => ({
      _tag: "UserTurn",
      ...entry,
      text: `${sender(letter, again)}: ${letter.text}`
    }))
  )

const toolName = (tool: string) => (tool.startsWith(toolPrefix) ? tool.slice(toolPrefix.length) : tool)

const toolCall = (tool: string, input: unknown) =>
  Effect.all([stamp, encodeJson(input).pipe(Effect.orDie)]).pipe(
    Effect.map(([entry, summary]): TranscriptEntry => ({ _tag: "ToolCall", ...entry, tool: toolName(tool), summary }))
  )

const agentTurn = (text: string) =>
  stamp.pipe(Effect.map((entry): TranscriptEntry => ({ _tag: "AgentTurn", ...entry, text })))

const prompt = (letter: Letter, again: boolean) => {
  const message = `Message from ${letter.from}:\n\n${letter.text}`

  return again ? `${againNote}\n\n${message}` : message
}

const endedBecause = (exit: Exit.Exit<void, unknown>) =>
  Exit.isSuccess(exit) ? "The Claude session ended." : Cause.pretty(exit.cause)

const workdirOf = (spec: AgentSpec) => (spec.workdir === undefined ? {} : { workdir: spec.workdir })

export const start = Effect.fn("AgentSession.start")(function* (spec: AgentSpec) {
  const claude = yield* ClaudeCode
  const ledger = yield* SessionLedger
  const terminals = yield* Terminals
  const random = yield* SecureRandom.SecureRandom
  const transcript = yield* PubSub.unbounded<TranscriptEntry>({ replay: keptEntries })
  const letters = yield* Queue.unbounded<Pending>()
  const inFlight = yield* Queue.unbounded<Deferred.Deferred<void, TurnFailed>>()
  const ended = yield* Deferred.make<void, TurnFailed>()
  const resume = yield* ledger.session(spec.name)
  const firstTools = yield* spec.outlets.pipe(Effect.flatMap((outlets) => handledTools(spec.name, outlets)))
  const laterTools = spec.outletChanges.pipe(
    Stream.mapEffect((outlets) => handledTools(spec.name, outlets)),
    Stream.provideService(Terminals, terminals)
  )
  const server = yield* McpBridge.serve(toolServer, firstTools, laterTools)

  const publish = (entry: Effect.Effect<TranscriptEntry, never, SecureRandom.SecureRandom>) =>
    entry.pipe(Effect.flatMap((made) => PubSub.publish(transcript, made)))

  const settleTurn = (failed: boolean) => (done: Deferred.Deferred<void, TurnFailed>) =>
    failed
      ? Deferred.fail(done, new TurnFailed({ agent: spec.name, message: "Claude reported the turn as failed." }))
      : Deferred.succeed(done, undefined)

  const turnEnded = (failed: boolean) =>
    Queue.poll(inFlight).pipe(
      Effect.flatMap(Option.match({ onNone: () => Effect.succeed(false), onSome: settleTurn(failed) }))
    )

  const record = Effect.fnUntraced(function* (event: HarnessEvent) {
    if (event._tag === "Started") return yield* ledger.recordSession(spec.name, event.session)
    if (event._tag === "Said") return yield* publish(agentTurn(event.text))
    if (event._tag === "Called") return yield* publish(toolCall(event.tool, event.input))

    return yield* turnEnded(event.failed)
  })

  const begin = Effect.fnUntraced(function* (pending: Pending) {
    const last = yield* ledger.lastLetter(spec.name)
    const again = Option.contains(last, pending.letter.id)

    yield* ledger.recordLetter(spec.name, pending.letter.id)
    yield* Queue.offer(inFlight, pending.done)
    yield* publish(userTurn(pending.letter, again))

    return prompt(pending.letter, again)
  })

  const prompts = Stream.fromQueue(letters).pipe(
    Stream.mapEffect(begin),
    Stream.provideService(SecureRandom.SecureRandom, random)
  )

  yield* claude.open({ resume, brief: spec.brief, tools: server, prompts, ...workdirOf(spec) }).pipe(
    Stream.runForEach(record),
    Effect.exit,
    Effect.flatMap((exit) => Deferred.fail(ended, new TurnFailed({ agent: spec.name, message: endedBecause(exit) }))),
    Effect.forkScoped
  )

  const take = Effect.fn("AgentSession.take")(function* (letter: Letter) {
    const done = yield* Deferred.make<void, TurnFailed>()

    yield* Queue.offer(letters, { letter, done })

    return yield* Effect.raceFirst(Deferred.await(done), Deferred.await(ended))
  })

  return { take, transcript: Stream.fromPubSub(transcript) }
})
