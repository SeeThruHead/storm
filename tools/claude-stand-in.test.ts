import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk"
import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import * as AgentSdk from "@storm/sessions/agent/AgentSdk.ts"
import { ClaudeCode, HarnessEvent } from "@storm/sessions/agent/ClaudeCode.ts"
import { draftsOf } from "@storm/sessions/agent/ClaudeTranscript.ts"
import { Cause, Config, Effect, Exit, FileSystem, Option, Path, Schema, Stream } from "effect"
import { z } from "zod"
import * as StandIn from "./claudeStandIn.ts"

const answered = (text: string) => Promise.resolve({ content: [{ type: "text" as const, text }] })

const tools = createSdkMcpServer({
  name: "storm",
  version: "1.0.0",
  tools: [
    tool("tell_storm_window", "Send a message to storm-window.", { text: z.string() }, ({ text }) =>
      answered(`sent: ${text}`)
    ),
    tool("record_event", "Record an event.", { kind: z.string(), text: z.string() }, () => answered("recorded"))
  ]
})

const script = (input: Readonly<Record<string, unknown>>): StandIn.Script => ({
  turns: [
    {
      when: "Message from storm-window",
      steps: [{ call: "tell_storm_window", input }, { say: "Told storm-window." }]
    }
  ]
})

const decodeLines = Schema.decodeUnknownEffect(Schema.Array(Schema.fromJsonString(Schema.Unknown)))

const linesIn = (text: string) => decodeLines(text.split("\n").filter((line) => line.trim() !== ""))

const encodeScript = Schema.encodeEffect(Schema.fromJsonString(StandIn.Script))

const decodeRecording = Schema.decodeEffect(Schema.fromJsonString(StandIn.Recording))

const played = Effect.fnUntraced(function* (input: Readonly<Record<string, unknown>>) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "stand-in-home-" })
  const workdir = yield* fs.makeTempDirectoryScoped({ prefix: "stand-in-work-" })
  const standIn = path.join(import.meta.dirname, "claude-stand-in")
  const tee = path.join(home, "tee-stand-in")
  yield* fs.makeDirectory(path.join(home, "stand-in"))
  yield* Effect.flatMap(encodeScript(script(input)), (text) =>
    fs.writeFileString(path.join(home, "stand-in", "script.json"), text)
  )
  yield* fs.writeFileString(tee, `#!/bin/sh\n'${standIn}' "$@" | tee -a '${home}/out.jsonl'\n`)
  yield* fs.chmod(tee, 0o755)

  const settings = {
    auth: "claude-login" as const,
    apiKey: Option.none(),
    executable: Option.some(tee),
    model: "claude-opus-5-5",
    cwd: workdir,
    home,
    path: yield* Config.NonEmptyString("PATH")
  }

  const events = yield* Stream.unwrap(
    Effect.map(ClaudeCode, (claude) =>
      claude.open({
        resume: Option.none(),
        brief: "You are a test agent.",
        workdir,
        tools,
        prompts: Stream.make("Message from storm-window:\n\nSay hello.")
      })
    )
  ).pipe(
    Stream.takeUntil(HarnessEvent.$is("Finished")),
    Stream.runCollect,
    Effect.timeout("10 seconds"),
    Effect.provide(AgentSdk.layer(settings))
  )

  const out = yield* Effect.flatMap(fs.readFileString(path.join(home, "out.jsonl")), linesIn)
  const projects = path.join(home, ".claude", "projects")
  const folders = yield* fs.readDirectory(projects)
  const sessions = yield* Effect.forEach(folders, (folder) => fs.readDirectory(path.join(projects, folder)))
  const sessionFile = path.join(projects, folders[0] ?? "", sessions[0]?.[0] ?? "")
  const fileText = yield* fs.readFileString(sessionFile)

  return { events: Array.from(events), out, fileText }
})

const recording = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path

  return yield* Effect.flatMap(
    fs.readFileString(path.join(import.meta.dirname, "fixtures", "claude-wire.json")),
    decodeRecording
  )
})

const misfitsOf = (templates: StandIn.Templates, messages: ReadonlyArray<unknown>, inFile: boolean) =>
  messages.flatMap((message) =>
    Option.match(StandIn.kindOf(message, inFile), {
      onNone: () => [],
      onSome: (kind) => StandIn.misfits(templates[kind], message, kind)
    })
  )

const tagsOf = (text: string) =>
  text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .flatMap(draftsOf)
    .map((draft) => draft._tag)

describe("the Claude stand-in", () => {
  it.live("plays its script through Storm's real adapter: the tool call reaches the tool and the turn finishes", () =>
    Effect.gen(function* () {
      const { events, out } = yield* played({ text: "hello" })
      const results = out.filter((message) => Option.contains(StandIn.kindOf(message, false), "tool-result"))

      assert.deepStrictEqual(
        events.map((event) => event._tag),
        ["Started", "Called", "Said", "Finished"]
      )
      assert.include(JSON.stringify(results), "sent: hello")
      assert.deepStrictEqual(events.at(-1), { _tag: "Finished", failed: false })
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("sends every message, and writes every session line, in the shape of the recorded real Claude", () =>
    Effect.gen(function* () {
      const recorded = yield* recording
      const templates = StandIn.templatesOf(recorded)
      const { out, fileText } = yield* played({ text: "hello" })
      const lines = yield* linesIn(fileText)

      assert.deepStrictEqual(misfitsOf(templates, out, false), [])
      assert.deepStrictEqual(misfitsOf(templates, lines, true), [])
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("writes a session file Storm reads the way it reads the recorded one", () =>
    Effect.gen(function* () {
      const recorded = yield* recording
      const { fileText } = yield* played({ text: "hello" })
      const recordedText = recorded.sessionFile.map((line) => JSON.stringify(line)).join("\n")

      assert.deepStrictEqual(tagsOf(fileText), ["UserTurn", "ToolCall", "AgentTurn"])
      assert.includeMembers(tagsOf(recordedText), ["UserTurn", "ToolCall", "AgentTurn"])
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.live("refuses a scripted call that does not fit the live tool schema, and the session fails at once", () =>
    Effect.gen(function* () {
      const outcome = yield* Effect.exit(played({ words: "hello" }))
      const why = Exit.isFailure(outcome) ? Cause.pretty(outcome.cause) : "it finished"

      assert.isTrue(Exit.isFailure(outcome))
      assert.notInclude(why, "TimeoutError")
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
