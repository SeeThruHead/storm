import { assert, describe, it } from "@effect/vitest"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { Option, Redacted, Stream } from "effect"
import * as AgentSdk from "./AgentSdk.ts"
import { ClaudeSessionId } from "./ClaudeCode.ts"

const base: AgentSdk.Settings = {
  auth: "claude-login",
  apiKey: Option.some(Redacted.make("sk-ant-test")),
  executable: Option.some("/home/sth/.local/bin/claude"),
  model: "claude-opus-5-5",
  cwd: "/home/sth/code/storm",
  home: "/home/sth",
  path: "/usr/bin"
}

const opening = {
  resume: Option.none(),
  brief: "You are storm-worker-3.",
  tools: { type: "sdk" as const, name: "storm", instance: new McpServer({ name: "storm", version: "1.0.0" }) },
  prompts: Stream.empty
}

describe("AgentSdk.options", () => {
  it("runs in the agent's own workdir when its node has one, and the deploy's default otherwise", () => {
    const own = AgentSdk.options(base, { ...opening, workdir: "/home/sth/worktrees/storm-pm" })
    const fallback = AgentSdk.options(base, opening)

    assert.strictEqual(own.cwd, "/home/sth/worktrees/storm-pm")
    assert.strictEqual(fallback.cwd, "/home/sth/code/storm")
  })

  it("with Shane's claude login, runs his own binary and never hands it an API key", () => {
    const chosen = AgentSdk.options(base, opening)

    assert.strictEqual(chosen.pathToClaudeCodeExecutable, "/home/sth/.local/bin/claude")
    assert.deepStrictEqual(chosen.env, { HOME: "/home/sth", PATH: "/usr/bin" })
  })

  it("with an API key, passes the key and nothing else from the environment", () => {
    const chosen = AgentSdk.options({ ...base, auth: "api-key" }, opening)

    assert.deepStrictEqual(chosen.env, { HOME: "/home/sth", PATH: "/usr/bin", ANTHROPIC_API_KEY: "sk-ant-test" })
  })

  it("gives the session only its storm tools, no built-ins, and resumes the session it is given", () => {
    const session = ClaudeSessionId.make("4f6c0f0e-6a59-4b9e-9d1e-2f3a1c7b8e01")
    const chosen = AgentSdk.options(base, { ...opening, resume: Option.some(session) })

    assert.deepStrictEqual(chosen.tools, [])
    assert.deepStrictEqual(chosen.allowedTools, ["mcp__storm"])
    assert.deepStrictEqual(Object.keys(chosen.mcpServers ?? {}), ["storm"])
    assert.strictEqual(chosen.resume, session)
  })
})
