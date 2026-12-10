import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { Schema } from "effect"

const asJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown))

const standInPath = resolve(import.meta.dirname, "../../../tools/claude-stand-in")

const asked = {
  reply: "Ask storm-pm to answer through the real backend",
  risk: "Ask storm-pm to raise a real risk",
  question: "Ask storm-pm to check the release with me"
}

const answered = {
  reply: "Heard you through the real backend",
  risk: "The real backend could drop this risk",
  question: "Shipping it, as you said"
}

const release = { question: "Ship the release?", options: ["Ship it", "Wait"] }

const script = {
  turns: [
    {
      when: "is being delivered again after an interruption",
      steps: [{ say: "I already asked Shane; waiting on his answer." }]
    },
    {
      when: asked.reply,
      steps: [{ call: "tell_storm_window", input: { text: answered.reply } }, { say: "Told storm-window." }]
    },
    {
      when: asked.risk,
      steps: [{ call: "record_event", input: { kind: "risk", text: answered.risk } }, { say: "Recorded the risk." }]
    },
    {
      when: asked.question,
      steps: [{ call: "ask", input: release }, { say: "Asked Shane about the release." }]
    },
    {
      when: `"${release.question}": Ship it`,
      steps: [{ call: "tell_storm_window", input: { text: answered.question } }, { say: "Told storm-window." }]
    }
  ]
}

const graphFor = (workdir: string) => ({
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" },
    "storm-window": { _tag: "Window", in: "storm", owner: "shane" },
    "storm-pm": {
      _tag: "Agent",
      in: "storm",
      role: "PM",
      workdir,
      brief: "You are storm-pm, a test agent played by the Claude stand-in."
    }
  },
  edges: [{ kind: "talks", from: "storm-window", to: "storm-pm" }],
  events: {
    risk: {
      label: "Risk",
      description: "Something an agent thinks could go wrong, raised before it does.",
      emittedBy: ["Agent"],
      marks: ["watching", "handled"]
    }
  }
})

export const realBackend = (): Readonly<Record<string, string>> => {
  const home = mkdtempSync(join(tmpdir(), "storm-real-home-"))
  const workdir = mkdtempSync(join(tmpdir(), "storm-real-work-"))
  const graph = join(home, "graph.json")
  mkdirSync(join(home, "stand-in"))
  writeFileSync(join(home, "stand-in", "script.json"), asJson(script))
  writeFileSync(graph, asJson(graphFor(workdir)))

  return {
    HOME: home,
    STORM_BACKEND: "real",
    STORM_GRAPH: graph,
    STORM_AGENT_CWD: workdir,
    STORM_CLAUDE_AUTH: "claude-login",
    STORM_CLAUDE_PATH: standInPath
  }
}
