import { describe, expect, it } from "@effect/vitest"
import { Definition } from "@storm/graph/Definition.ts"
import { mapping, processes } from "@storm/graph/Defaults.ts"
import { Schema } from "effect"
import { composerHint, entries } from "./Derive.ts"
import { initialState } from "./Live.ts"

describe("composerHint", () => {
  it("asks for a plain message while nothing has loaded", () => {
    expect(composerHint(initialState)).toBe("Message")
  })
})

const graph = Schema.decodeSync(Definition)({
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    alpha: { _tag: "Group", display: "Alpha", level: "slice", boundary: "home" },
    "alpha-pm": { _tag: "Agent", in: "alpha", role: "PM" },
    "alpha-lead": { _tag: "Agent", in: "alpha", role: "lead" },
    "alpha-window": { _tag: "Window", in: "alpha", owner: "shane" },
    beta: { _tag: "Group", display: "Beta", level: "slice", boundary: "home" },
    "beta-pm": { _tag: "Agent", in: "beta", role: "PM" }
  },
  edges: [{ kind: "talks", from: "alpha-window", to: "alpha-lead" }]
})

describe("entries", () => {
  it("leads each sidebar entry with the agent its window is wired to, else the agent its process chats through", () => {
    const state = { ...initialState, graph, mapping, processes }

    expect(entries(state).map((entry) => [entry.slice.display, entry.leader])).toStrictEqual([
      ["Alpha", "alpha-lead"],
      ["Beta", "beta-pm"]
    ])
  })
})
