import { type Options, type SDKUserMessage, query } from "@anthropic-ai/claude-agent-sdk"
import { Config, Effect, Layer, Option, Redacted, Stream } from "effect"
import { ClaudeCode, HarnessFailed, type Opening, decode } from "./ClaudeCode.ts"

export const settings = Config.all({
  auth: Config.Literals(["api-key", "claude-login"], "STORM_CLAUDE_AUTH"),
  apiKey: Config.option(Config.Redacted("ANTHROPIC_API_KEY")),
  executable: Config.option(Config.NonEmptyString("STORM_CLAUDE_PATH")),
  model: Config.NonEmptyString("STORM_CLAUDE_MODEL").pipe(Config.withDefault("claude-opus-5-5")),
  cwd: Config.NonEmptyString("STORM_AGENT_CWD"),
  home: Config.NonEmptyString("HOME"),
  path: Config.NonEmptyString("PATH")
})

export type Settings = typeof settings extends Config.Config<infer A> ? A : never

const apiKeyEnvironment = (chosen: Settings) =>
  Option.match(chosen.apiKey, {
    onNone: () => ({}),
    onSome: (key) => ({ ANTHROPIC_API_KEY: Redacted.value(key) })
  })

const environment = (chosen: Settings) => ({
  HOME: chosen.home,
  PATH: chosen.path,
  ...(chosen.auth === "api-key" ? apiKeyEnvironment(chosen) : {})
})

const executable = (chosen: Settings) =>
  Option.match(chosen.executable, {
    onNone: () => ({}),
    onSome: (path) => ({ pathToClaudeCodeExecutable: path })
  })

const resumed = (opening: Opening) =>
  Option.match(opening.resume, {
    onNone: () => ({}),
    onSome: (session) => ({ resume: session })
  })

export const options = (chosen: Settings, opening: Opening): Options => ({
  cwd: opening.workdir ?? chosen.cwd,
  model: chosen.model,
  env: environment(chosen),
  systemPrompt: opening.brief,
  settingSources: [],
  tools: [],
  mcpServers: { [opening.tools.name]: opening.tools },
  allowedTools: [`mcp__${opening.tools.name}`],
  permissionMode: "dontAsk",
  ...executable(chosen),
  ...resumed(opening)
})

const userMessage = (text: string): SDKUserMessage => ({
  type: "user",
  message: { role: "user", content: text },
  parent_tool_use_id: null
})

const failed = (error: unknown) => new HarnessFailed({ message: String(error) })

const open = (chosen: Settings) => (opening: Opening) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const context = yield* Effect.context()
      const prompt = Stream.toAsyncIterableWith(opening.prompts.pipe(Stream.map(userMessage)), context)
      const session = query({ prompt, options: options(chosen, opening) })

      yield* Effect.addFinalizer(() => Effect.sync(() => session.close()))

      return Stream.fromAsyncIterable(session, failed).pipe(
        Stream.mapEffect(decode),
        Stream.flatMap(Stream.fromIterable)
      )
    })
  )

export const layer = (chosen: Settings) => Layer.succeed(ClaudeCode, ClaudeCode.of({ open: open(chosen) }))

export const layerConfig = Layer.unwrap(
  Effect.gen(function* () {
    const chosen = yield* settings

    return layer(chosen)
  })
)
