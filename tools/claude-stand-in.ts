import { createInterface } from "node:readline"
import { BunRuntime, BunServices } from "@effect/platform-bun"
import {
  type Cause,
  Config,
  DateTime,
  Deferred,
  Effect,
  FileSystem,
  HashMap,
  Option,
  Path,
  Predicate,
  Queue,
  Ref,
  Schema,
  Stream
} from "effect"
import { SecureRandom } from "effect/crypto"
import * as StandIn from "./claudeStandIn.ts"

const decodeLine = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))

const decodeRecording = Schema.decodeEffect(Schema.fromJsonString(StandIn.Recording))

const decodeScript = Schema.decodeEffect(Schema.fromJsonString(StandIn.Script))

const Manifest = Schema.Struct({
  toolsListResult: Schema.Struct({ tools: Schema.Array(StandIn.ToolSchema) })
})

const Initialize = Schema.Struct({
  type: Schema.Literal("control_request"),
  request_id: Schema.String,
  request: Schema.Struct({
    subtype: Schema.Literal("initialize"),
    sdkMcpServerManifests: Schema.optionalKey(Schema.Record(Schema.String, Manifest))
  })
})

const Answer = Schema.Struct({
  type: Schema.Literal("control_response"),
  response: Schema.Struct({
    request_id: Schema.String,
    response: Schema.optionalKey(
      Schema.Struct({
        mcp_response: Schema.Struct({
          result: Schema.optionalKey(Schema.Struct({ content: Schema.Array(Schema.Unknown) }))
        })
      })
    )
  })
})

const Prompt = Schema.Struct({
  type: Schema.Literal("user"),
  message: Schema.Struct({ content: Schema.String })
})

const isInitialize = Schema.is(Initialize)
const isAnswer = Schema.is(Answer)
const isPrompt = Schema.is(Prompt)

type Server = { readonly name: string; readonly tools: ReadonlyArray<StandIn.ToolSchema> }

const noServer: Server = { name: "storm", tools: [] }

const serverOf = (initialize: typeof Initialize.Type): Server =>
  Option.match(Option.fromNullishOr(Object.entries(initialize.request.sdkMcpServerManifests ?? {})[0]), {
    onNone: () => noServer,
    onSome: ([name, manifest]) => ({ name, tools: manifest.toolsListResult.tools })
  })

const resumedFrom = (args: ReadonlyArray<string>) =>
  args.includes("--resume") ? Option.fromNullishOr(args[args.indexOf("--resume") + 1]) : Option.none<string>()

const projectFolder = (workdir: string) => workdir.replace(/[^A-Za-z0-9]/g, "-")

const shortly = (text: string) => text.split("\n").find((line) => line.trim() !== "") ?? text

const written = (line: unknown) => Effect.sync(() => process.stdout.write(`${JSON.stringify(line)}\n`))

const toolNames = (server: Server) => server.tools.map((tool) => `mcp__${server.name}__${tool.name}`)

const misfit = (server: Server, step: typeof StandIn.Call.Type): ReadonlyArray<string> => {
  const tool = server.tools.find((one) => one.name === step.call)

  if (tool === undefined) return [`Storm offers no tool named ${step.call}`]

  return StandIn.problemsWith(tool, step.input)
}

const lastSaid = (spoken: ReadonlyArray<Option.Option<string>>) =>
  Option.getOrElse(Option.firstSomeOf(spoken.toReversed()), () => "done")

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const random = yield* SecureRandom.SecureRandom
  const home = yield* Config.NonEmptyString("HOME")
  const cwd = process.cwd()
  const resumed = resumedFrom(process.argv.slice(2))

  const recording = yield* Effect.flatMap(
    fs.readFileString(path.join(import.meta.dirname, "fixtures", "claude-wire.json")),
    decodeRecording
  )

  const templates = StandIn.templatesOf(recording)
  const script = yield* Effect.flatMap(fs.readFileString(path.join(home, "stand-in", "script.json")), decodeScript)
  const newSession = yield* random.uuidV7()
  const session = Option.getOrElse(resumed, () => newSession)
  const folder = path.join(home, ".claude", "projects", projectFolder(cwd))
  const file = path.join(folder, `${session}.jsonl`)
  yield* fs.makeDirectory(folder, { recursive: true })

  const server = yield* Ref.make(noServer)
  const lastLine = yield* Ref.make<string | null>(null)
  const counter = yield* Ref.make(0)
  const waiting = yield* Ref.make(HashMap.empty<string, Deferred.Deferred<ReadonlyArray<unknown>>>())
  const prompts = yield* Queue.unbounded<string, Cause.Done>()

  const counted = Ref.updateAndGet(counter, (count) => count + 1)

  const fresh = Effect.gen(function* () {
    const uuid = yield* random.uuidV7()
    const now = yield* DateTime.now
    const parent = yield* Ref.getAndSet(lastLine, uuid)

    return { session, uuid, parent, at: DateTime.formatIso(now), cwd }
  })

  const out = (render: (ids: StandIn.Ids) => unknown) => Effect.flatMap(fresh, (ids) => written(render(ids)))

  const kept = (render: (ids: StandIn.Ids) => unknown) =>
    Effect.flatMap(fresh, (ids) => fs.writeFileString(file, `${JSON.stringify(render(ids))}\n`, { flag: "a" }))

  const answerTo = Effect.fnUntraced(function* (requestId: string, call: Parameters<typeof StandIn.mcpCall>[3]) {
    const { name } = yield* Ref.get(server)
    const answer = yield* Deferred.make<ReadonlyArray<unknown>>()
    yield* Ref.update(waiting, HashMap.set(requestId, answer))
    yield* written(StandIn.mcpCall(templates, requestId, name, call))

    return yield* Deferred.await(answer)
  })

  const called = Effect.fnUntraced(function* (step: typeof StandIn.Call.Type) {
    const current = yield* Ref.get(server)
    const problems = misfit(current, step)

    if (problems.length > 0)
      return yield* Effect.die(`The stand-in's script doesn't fit Storm's tools: ${problems.join("; ")}`)
    const count = yield* counted
    const toolUseId = `toolu_standin${count}`
    const messageId = `msg_standin${count}`

    const block = {
      type: "tool_use" as const,
      id: toolUseId,
      name: `mcp__${current.name}__${step.call}`,
      input: step.input
    }

    yield* out((ids) => StandIn.assistant(templates, ids, block, messageId))
    yield* kept((ids) => StandIn.fileAssistant(templates, ids, block, messageId))
    const requestId = yield* random.uuidV7()
    const content = yield* answerTo(requestId, { id: count, name: step.call, input: step.input, toolUseId })
    const result = { toolUseId, content }
    yield* out((ids) => StandIn.toolResult(templates, ids, result))
    yield* kept((ids) => StandIn.fileToolResult(templates, ids, result))

    return Option.none<string>()
  })

  const said = Effect.fnUntraced(function* (text: string) {
    const count = yield* counted
    const block = { type: "text" as const, text }
    yield* out((ids) => StandIn.assistant(templates, ids, block, `msg_standin${count}`))
    yield* kept((ids) => StandIn.fileAssistant(templates, ids, block, `msg_standin${count}`))

    return Option.some(text)
  })

  const stepped = (step: StandIn.Step) => (StandIn.isCall(step) ? called(step) : said(step.say))

  const unscripted = Effect.fnUntraced(function* (prompt: string) {
    const missing = `The stand-in has no script for: ${shortly(prompt)}`
    yield* said(missing)
    yield* out((ids) => StandIn.finished(templates, ids, missing, 1, true))
  })

  const played = Effect.fnUntraced(function* (scripted: StandIn.Turn) {
    const spoken = yield* Effect.forEach(scripted.steps, stepped)
    yield* out((ids) => StandIn.finished(templates, ids, lastSaid(spoken), scripted.steps.length, false))
  })

  const turn = Effect.fnUntraced(function* (prompt: string) {
    const current = yield* Ref.get(server)
    yield* kept((ids) => StandIn.fileUser(templates, ids, prompt))
    yield* out((ids) => StandIn.init(templates, ids, toolNames(current)))
    yield* Option.match(StandIn.turnFor(script, prompt), { onNone: () => unscripted(prompt), onSome: played })
  })

  const settled = (requestId: string, content: ReadonlyArray<unknown>) =>
    Effect.flatMap(Ref.get(waiting), (all) =>
      Option.match(HashMap.get(all, requestId), {
        onNone: () => Effect.void,
        onSome: (answer) => Deferred.succeed(answer, content)
      })
    )

  const heard = (message: unknown) => {
    if (isInitialize(message))
      return Ref.set(server, serverOf(message)).pipe(
        Effect.andThen(written(StandIn.initialized(templates, message.request_id)))
      )

    if (isAnswer(message))
      return settled(message.response.request_id, message.response.response?.mcp_response.result?.content ?? [])

    if (isPrompt(message)) return Queue.offer(prompts, message.message.content)

    return Effect.void
  }

  const reading = Stream.fromAsyncIterable(createInterface({ input: process.stdin }), (error) => String(error)).pipe(
    Stream.filter((line) => Predicate.isString(line) && line.trim() !== ""),
    Stream.mapEffect((line) => decodeLine(line)),
    Stream.runForEach(heard),
    Effect.andThen(Queue.end(prompts))
  )

  const playing = Stream.runForEach(Stream.fromQueue(prompts), turn)

  yield* Effect.all([reading, playing], { concurrency: "unbounded", discard: true })
}).pipe(Effect.scoped, Effect.orDie)

BunRuntime.runMain(program.pipe(Effect.provide([BunServices.layer, SecureRandom.layerWebCrypto])))
