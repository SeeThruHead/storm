import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk"
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { ClaudeCode } from "@storm/sessions/agent/ClaudeCode.ts"
import { HarnessEvent } from "@storm/sessions/agent/ClaudeCode.ts"
import * as AgentSdk from "@storm/sessions/agent/AgentSdk.ts"
import { type Cause, Config, Console, Effect, FileSystem, Option, Path, Queue, Ref, Schema, Stream } from "effect"
import { z } from "zod"
import { isReadLine, redacted, scrubbed } from "./claudeScrub.ts"

const prompts = [
  "Message from storm-window:\n\nPlease answer with tell_storm_window, saying that the fixture recording works.",
  "Message from storm-window:\n\nNow record a decision with record_event, kind decision, text: Keep the fixture small. Then tell storm-window it is done."
]

const brief = "You are storm-pm, a test agent. Use only your tools, and keep every answer to one short sentence."

const answered = (text: string) => Promise.resolve({ content: [{ type: "text" as const, text }] })

const tools = createSdkMcpServer({
  name: "storm",
  version: "1.0.0",
  tools: [
    tool("tell_storm_window", "Send a message to storm-window.", { text: z.string() }, () => answered("sent")),
    tool("record_event", "Record an event of a kind the graph declares.", { kind: z.string(), text: z.string() }, () =>
      answered("recorded")
    )
  ]
})

const wrapper = (real: string, folder: string) =>
  [
    "#!/bin/sh",
    "set -eu",
    `tee -a '${folder}/to-claude.jsonl' | '${real}' "$@" | tee -a '${folder}/from-claude.jsonl'`,
    ""
  ].join("\n")

const projectFolder = (workdir: string) => workdir.replace(/[^A-Za-z0-9]/g, "-")

const Recording = Schema.Struct({
  claudeCodeVersion: Schema.String,
  toClaude: Schema.Array(Schema.Unknown),
  fromClaude: Schema.Array(Schema.Unknown),
  sessionFile: Schema.Array(Schema.Unknown)
})

const decodeLine = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown))

const linesOf = (text: string) =>
  Effect.forEach(
    text.split("\n").filter((line) => line.trim() !== ""),
    (line) => decodeLine(line)
  )

const VersionLine = Schema.Struct({ claude_code_version: Schema.String })

const versionIn = (messages: ReadonlyArray<unknown>) =>
  Option.getOrElse(
    Option.firstSomeOf(messages.map((message) => Schema.decodeUnknownOption(VersionLine)(message))),
    () => ({ claude_code_version: "unknown" })
  ).claude_code_version

const recorded = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const home = yield* Config.NonEmptyString("HOME")
  const real = yield* Config.NonEmptyString("CLAUDE_REAL")
  const out = yield* Config.NonEmptyString("CLAUDE_RECORD_TO")
  const folder = yield* fs.makeTempDirectoryScoped({ prefix: "claude-record-" })
  const workdir = yield* fs.makeTempDirectoryScoped({ prefix: "claude-work-" })
  const tee = path.join(folder, "tee-claude")
  yield* fs.writeFileString(tee, wrapper(real, folder))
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

  const queue = yield* Queue.unbounded<string, Cause.Done>()
  const sent = yield* Ref.make(0)
  yield* Queue.offer(queue, prompts[0] ?? "")

  const next = (event: HarnessEvent) =>
    HarnessEvent.$is("Finished")(event)
      ? Effect.flatMap(
          Ref.updateAndGet(sent, (count) => count + 1),
          (count) => (count < prompts.length ? Queue.offer(queue, prompts[count] ?? "") : Queue.end(queue))
        )
      : Effect.void

  const events = yield* Stream.unwrap(
    Effect.map(ClaudeCode, (claude) =>
      claude.open({ resume: Option.none(), brief, workdir, tools, prompts: Stream.fromQueue(queue) })
    )
  ).pipe(Stream.tap(next), Stream.runCollect, Effect.provide(AgentSdk.layer(settings)))

  const started = Array.from(events)
    .filter(HarnessEvent.$is("Started"))
    .map((event) => event.session)

  const session = yield* Effect.fromNullishOr(started[0]).pipe(Effect.orDie)
  const sessionPath = path.join(home, ".claude", "projects", projectFolder(workdir), `${session}.jsonl`)

  const read = (file: string) =>
    Effect.flatMap(fs.readFileString(file), linesOf).pipe(Effect.map((lines) => lines.map(redacted)))

  const fromClaude = yield* read(path.join(folder, "from-claude.jsonl"))

  const recording = {
    claudeCodeVersion: versionIn(fromClaude),
    toClaude: yield* read(path.join(folder, "to-claude.jsonl")),
    fromClaude,
    sessionFile: (yield* read(sessionPath)).filter(isReadLine)
  }

  const json = yield* Schema.encodeEffect(Schema.toCodecJson(Recording))(recording)
  yield* fs.writeFileString(out, `${scrubbed(JSON.stringify(json, null, 2), { home, workdir })}\n`)
  yield* Console.log(`Recorded ${fromClaude.length} messages from Claude ${recording.claudeCodeVersion} to ${out}`)
}).pipe(Effect.scoped)

BunRuntime.runMain(recorded.pipe(Effect.provide(BunServices.layer)))
