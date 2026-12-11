import { BunFileSystem } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { Graph } from "@storm/graph/Graph.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { start } from "@storm/primitives/Fact.ts"
import { FactLog } from "@storm/primitives/FactLog.ts"
import { FactLogRepo } from "@storm/primitives/FactLogRepo.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { Sessions } from "@storm/sessions/Sessions.ts"
import * as Recorded from "@storm/sessions/agent/Recorded.ts"
import { Effect, FileSystem, Layer, Logger, Option, Queue, Redacted, Ref, References, Schedule, Stream } from "effect"
import { actions } from "../contract.ts"
import * as Api from "./Api.ts"
import * as Real from "./Real.ts"

const stormPm = NodeName.make("storm-pm")

const window = NodeName.make("storm-window")

const graph = {
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" },
    "storm-window": { _tag: "Window", in: "storm", owner: "shane" },
    "storm-pm": { _tag: "Agent", in: "storm", role: "PM" }
  },
  edges: [{ kind: "talks", from: "storm-window", to: "storm-pm" }]
}

const session = "7d1e9a52-3c1b-4f0e-9a6d-2b8c4e5f6a01"

const init = { type: "system", subtype: "init", session_id: session }

const calling = (tool: string, input: Record<string, unknown>) => ({
  type: "assistant",
  parent_tool_use_id: null,
  message: { content: [{ type: "tool_use", id: "toolu_01", name: `mcp__storm__${tool}`, input }] }
})

const saying = (text: string) => ({
  type: "assistant",
  parent_tool_use_id: null,
  message: { content: [{ type: "text", text }] }
})

const done = { type: "result", is_error: false }

const turnOf =
  (first: ReadonlyArray<unknown>): Recorded.TurnFor =>
  (_, turn) =>
    turn === 0 ? first : [init, saying("Noted."), done]

const settings = (directory: string): Real.Settings => ({
  data: `${directory}/data`,
  graph: `${directory}/graph.json`,
  home: directory,
  shell: "/bin/bash",
  path: "/usr/bin:/bin",
  machine: "sthdev",
  terminals: "in-process",
  agents: Option.none()
})

const prepared = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const directory = yield* fs.makeTempDirectoryScoped()
  yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(graph))

  return directory
})

const eventually = <A>(read: Effect.Effect<A>, ready: (value: A) => boolean) =>
  read.pipe(
    Effect.filterOrFail(ready),
    Effect.retry(Schedule.spaced("50 millis")),
    Effect.timeout("10 seconds"),
    Effect.orDie
  )

const firstOf = <T extends TranscriptEntry["_tag"]>(entries: Stream.Stream<TranscriptEntry, unknown>, tag: T) =>
  entries.pipe(
    Stream.filter((entry): entry is Extract<TranscriptEntry, { readonly _tag: T }> => entry._tag === tag),
    Stream.runHead,
    Effect.flatMap(Effect.fromOption),
    Effect.timeout("10 seconds"),
    Effect.orDie
  )

const resultText = (result: Recorded.ToolResult | undefined) => JSON.stringify(result?.result ?? null)

describe("questions and secrets in the real composition", () => {
  it.live(
    "an agent's turn asks Shane, waits while he reads it, and goes on with his answer",
    () =>
      Effect.gen(function* () {
        const directory = yield* prepared
        const claude = yield* Recorded.reflecting(
          turnOf([
            init,
            calling("ask", { question: "Rail or composer?", options: ["Rail", "Composer"] }),
            saying("Going with what Shane picked."),
            done
          ])
        )

        yield* Effect.gen(function* () {
          const sessions = yield* Sessions
          const storm = yield* Graph
          const [conversation] = yield* sessions.sessions(stormPm)
          const opened = yield* Effect.fromNullishOr(conversation)

          yield* storm.sendFromWindow(window, "Where should the picker go?", owner)
          const question = yield* firstOf(sessions.transcript(opened.id), "Question")
          const whileAsking = yield* sessions.agents
          const unanswered = yield* Ref.get(claude.results)
          yield* sessions.answer(opened.id, question.id, "Composer", owner)
          const answered = yield* firstOf(sessions.transcript(opened.id), "Answered")
          const results = yield* eventually(Ref.get(claude.results), (all) => all.length >= 1)
          const twice = yield* Effect.flip(sessions.answer(opened.id, question.id, "Rail", owner))
          const history = yield* sessions
            .transcriptBatches(opened.id)
            .pipe(Stream.runHead, Effect.timeout("10 seconds"))
          const firstBatch = Option.getOrElse(history, () => [])

          assert.deepStrictEqual([question.question, question.options], ["Rail or composer?", ["Rail", "Composer"]])
          assert.deepStrictEqual(
            whileAsking.map((status) => [status.agent, status.state]),
            [[stormPm, "working"]]
          )
          assert.deepStrictEqual(unanswered, [])
          assert.deepStrictEqual([answered.question, answered.answer], [question.id, "Composer"])
          assert.deepStrictEqual(
            firstBatch.flatMap((entry) => (entry._tag === "Question" || entry._tag === "Answered" ? [entry._tag] : [])),
            ["Question", "Answered"]
          )
          assert.strictEqual(results[0]?.tool, "ask")
          assert.include(resultText(results[0]), "Composer")
          assert.strictEqual(twice._tag, "AlreadyAnswered")
        }).pipe(Effect.provide(Real.recorded(settings(directory), claude.layer)))
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )

  it.live(
    "a secret Shane stores lands in a file only its owner reads, and its value is in no fact and no log line",
    () =>
      Effect.gen(function* () {
        const directory = yield* prepared
        const value = "ghp_test-secret-not-real"
        const lines = yield* Queue.unbounded<string>()
        const capture = Logger.make((options) => {
          Queue.offerUnsafe(lines, Logger.formatSimple.log(options))
        })
        const claude = yield* Recorded.reflecting(
          turnOf([
            init,
            calling("ask_secret", { name: "gitea_token", reason: "to open pull requests" }),
            saying("Stored, thanks."),
            done
          ])
        )
        const storm = serve(actions, Api.handlers.pipe(Layer.provide(Real.recorded(settings(directory), claude.layer))))

        yield* Effect.gen(function* () {
          const rpc = yield* client(actions)
          const [conversation] = yield* rpc.ListSessions({ agent: stormPm })
          const opened = yield* Effect.fromNullishOr(conversation)

          yield* rpc.SendFromWindow({ window, text: "Can you open the pull request?" })
          const request = yield* firstOf(rpc.WatchTranscript({ session: opened.id }), "SecretAsked")
          yield* rpc.StoreSecret({ session: opened.id, request: request.id, value: Redacted.make(value) })
          yield* firstOf(rpc.WatchTranscript({ session: opened.id }), "SecretStored")
          const results = yield* eventually(Ref.get(claude.results), (all) => all.length >= 1)

          assert.strictEqual(request.path, `${directory}/data/secrets/storm-pm/gitea_token`)
          assert.include(resultText(results[0]), request.path)
          assert.notInclude(resultText(results[0]), value)
        }).pipe(Effect.provide(storm.pipe(Layer.provideMerge(Logger.layer([capture])))))

        const fs = yield* FileSystem.FileSystem
        const file = `${directory}/data/secrets/storm-pm/gitea_token`
        const kept = yield* fs.readFileString(file)
        const info = yield* fs.stat(file)
        const facts = yield* Effect.flatMap(Effect.service(FactLog), (log) => log.after(start, 10_000)).pipe(
          Effect.provide(FactLog.layer([]).pipe(Layer.provide(FactLogRepo.sqlite(`${directory}/data/facts.db`))))
        )
        const logged = yield* Queue.takeAll(lines)

        assert.strictEqual(kept, value)
        assert.strictEqual(info.mode & 0o777, 0o600)
        assert.includeMembers(
          facts.map((fact) => fact.kind),
          ["agent.secret-asked", "agent.secret-stored"]
        )
        assert.isFalse(JSON.stringify(facts).includes(value))
        assert.isAbove(logged.length, 0)
        assert.isFalse(logged.some((line) => line.includes(value)))
      }).pipe(
        Effect.scoped,
        Effect.provide(BunFileSystem.layer),
        Effect.provideService(References.MinimumLogLevel, "All")
      ),
    { timeout: 30_000 }
  )
})

const worker = NodeName.make("storm-worker-x")

const withWorker = {
  nodes: { ...graph.nodes, "storm-worker-x": { _tag: "Agent", in: "storm", role: "Worker" } },
  edges: [...graph.edges, { kind: "talks", from: "storm-pm", to: "storm-worker-x" }]
}

const leadThenWorker: Recorded.TurnFor = (prompt) =>
  prompt.startsWith("Message from storm-pm")
    ? [init, calling("ask", { question: "Which branch?", options: [] }), done]
    : [init, calling("tell_storm_worker_x", { text: "Take the picker ticket." }), done]

describe("a late answer to an agent Shane is not wired to", () => {
  it.live(
    "is refused with a reason the chat shows, not dropped",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem
        const directory = yield* prepared
        yield* fs.writeFileString(`${directory}/graph.json`, JSON.stringify(withWorker))
        const claude = yield* Recorded.reflecting(leadThenWorker)
        const composed = Real.recorded(settings(directory), claude.layer)

        const asked = yield* Effect.gen(function* () {
          const sessions = yield* Sessions
          const storm = yield* Graph
          const [conversation] = yield* sessions.sessions(worker)
          const opened = yield* Effect.fromNullishOr(conversation)

          yield* storm.sendFromWindow(window, "Get the worker on the picker.", owner)
          const question = yield* firstOf(sessions.transcript(opened.id), "Question")

          return { session: opened.id, question: question.id }
        }).pipe(Effect.provide(composed), Effect.scoped)

        const refused = yield* Effect.gen(function* () {
          const sessions = yield* Sessions
          const expired = yield* firstOf(sessions.transcript(asked.session), "AskExpired")
          const refusal = yield* Effect.flip(sessions.answer(asked.session, asked.question, "main", owner))

          return { expired, refusal }
        }).pipe(Effect.provide(composed))

        assert.strictEqual(refused.expired.ask, asked.question)
        assert.strictEqual(refused.refusal._tag, "NotWiredToWindow")
        assert.include(refused.refusal.message, "storm-worker-x isn't wired to your window")
        assert.include(refused.refusal.message, "answer through its lead")
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})

const heardLate = (prompt: string) =>
  prompt.startsWith("Message from storm-window:") && prompt.includes("Shane answered the question you asked earlier")

const redelivered = (prompt: string) => prompt.includes("is being delivered again after an interruption")

const askThenHear: Recorded.TurnFor = (prompt) => {
  if (heardLate(prompt)) return [init, calling("tell_storm_window", { text: "Got your answer." }), done]
  if (redelivered(prompt)) return [init, saying("I already asked Shane; waiting on his answer."), done]

  return [init, calling("ask", { question: "Ship it today?", options: ["Yes", "No"] }), done]
}

describe("a late answer to an agent wired to Shane's window", () => {
  it.live(
    "arrives in the agent's mailbox as a letter after a restart, and its next turn acts on it",
    () =>
      Effect.gen(function* () {
        const directory = yield* prepared
        const claude = yield* Recorded.reflecting(askThenHear)
        const composed = Real.recorded(settings(directory), claude.layer)

        const asked = yield* Effect.gen(function* () {
          const sessions = yield* Sessions
          const storm = yield* Graph
          const [conversation] = yield* sessions.sessions(stormPm)
          const opened = yield* Effect.fromNullishOr(conversation)

          yield* storm.sendFromWindow(window, "Can we ship the picker?", owner)
          const question = yield* firstOf(sessions.transcript(opened.id), "Question")

          return { session: opened.id, question: question.id }
        }).pipe(Effect.provide(composed), Effect.scoped)

        const heard = yield* Effect.gen(function* () {
          const sessions = yield* Sessions
          yield* firstOf(sessions.transcript(asked.session), "AskExpired")
          yield* sessions.answer(asked.session, asked.question, "Yes, today", owner)
          const answered = yield* firstOf(sessions.transcript(asked.session), "Answered")
          const results = yield* eventually(Ref.get(claude.results), (all) =>
            all.some((result) => result.tool === "tell_storm_window")
          )

          return { answered, results }
        }).pipe(Effect.provide(composed))

        assert.strictEqual(heard.answered.answer, "Yes, today")
        assert.deepStrictEqual(
          heard.results.map((result) => result.tool),
          ["tell_storm_window"]
        )
      }).pipe(Effect.scoped, Effect.provide(BunFileSystem.layer)),
    { timeout: 30_000 }
  )
})
