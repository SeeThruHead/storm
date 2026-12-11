import { describe, expect, it } from "@effect/vitest"
import { Definition } from "@storm/graph/Definition.ts"
import { mapping, processes } from "@storm/graph/Defaults.ts"
import { EntryId, NodeName } from "@storm/kernel/Ids.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { DateTime, Schema } from "effect"
import { composerHint, entries, promptKeys, prompts } from "./Derive.ts"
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

const turn = (n: number, text: string): TranscriptEntry => ({
  _tag: "UserTurn",
  id: EntryId.make(`0190d000-0000-7000-8000-00000000000${n}`),
  at: DateTime.makeUnsafe(n * 1000),
  text
})

describe("promptKeys", () => {
  it("walks the same prompts the rail shows, from the joined transcript of every session the agent had", () => {
    const joined = [
      turn(1, "alpha-window: Asked before the agent restarted"),
      {
        _tag: "AgentTurn",
        id: EntryId.make("0190d000-0000-7000-8000-000000000002"),
        at: DateTime.makeUnsafe(2000),
        text: "Done"
      },
      turn(3, "alpha-window: Asked after the restart")
    ] satisfies ReadonlyArray<TranscriptEntry>

    const transcript = { agent: NodeName.make("alpha-lead"), session: null, entries: joined }
    const state = { ...initialState, graph, mapping, processes, transcript, messagesLoaded: true }

    expect(promptKeys(state)).toStrictEqual(prompts(state).map((prompt) => prompt.id))
    expect(prompts({ ...state, messagesLoaded: false })).toStrictEqual([])
    expect(prompts(state).map((prompt) => prompt.label)).toStrictEqual([
      "Asked before the agent restarted",
      "Asked after the restart"
    ])
  })

  it("ignores a transcript that belongs to another agent than the one being chatted with", () => {
    const transcript = {
      agent: NodeName.make("beta-pm"),
      session: null,
      entries: [turn(1, "alpha-window: Not this chat")]
    }

    const state = { ...initialState, graph, mapping, processes, transcript, messagesLoaded: true }

    expect(promptKeys(state)).toStrictEqual([])
  })
})
