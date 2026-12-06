import { assert, describe, it } from "@effect/vitest"
import { EntryId, NodeName } from "@storm/kernel/Ids.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { DateTime, Schema } from "effect"
import { thread } from "./Thread.ts"
import type { ChatItem, MessageSent } from "./Thread.ts"

const window = Schema.decodeSync(NodeName)("storm-window")
const pm = Schema.decodeSync(NodeName)("storm-pm")
const lead = Schema.decodeSync(NodeName)("storm-lead")

const at = (second: number) => DateTime.makeUnsafe(second * 1000)

const entryId = (n: number) => Schema.decodeSync(EntryId)(`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`)

const sent = (from: NodeName, to: NodeName, text: string, second: number): MessageSent => ({
  _tag: "MessageSent",
  at: at(second),
  from,
  to,
  along: "talks",
  text
})

const tool = (n: number, name: string, second: number): TranscriptEntry => ({
  _tag: "ToolCall",
  id: entryId(n),
  at: at(second),
  tool: name,
  summary: `${name} ran`
})

const shape = (items: ReadonlyArray<ChatItem>): ReadonlyArray<string> =>
  items.map((item) => {
    if (item._tag === "Said") return `${item.mine ? "me" : item.who}: ${item.text}`
    if (item._tag === "Tools") return `tools: ${item.calls.map((call) => call.tool).join(", ")}`
    return `sending: ${item.text}`
  })

describe("thread", () => {
  it("puts the leader's turns and the window's messages in time order, folding tool calls that run together", () => {
    const items = thread(
      window,
      [sent(window, pm, "Plan it", 1), sent(pm, window, "Got it", 5), sent(pm, lead, "Not for Shane", 6)],
      {
        agent: pm,
        entries: [
          { _tag: "UserTurn", id: entryId(1), at: at(2), text: "Plan it" },
          tool(2, "read", 3),
          tool(3, "bash", 4),
          { _tag: "AgentTurn", id: entryId(4), at: at(7), text: "Here is the plan" }
        ]
      },
      [{ key: "out-0", text: "And the rail", failed: null }]
    )

    assert.deepStrictEqual(shape(items), [
      "me: Plan it",
      "tools: read, bash",
      "storm-pm: Got it",
      "storm-pm: Here is the plan",
      "sending: And the rail"
    ])
  })

  it("keeps tool calls apart when something was said between them", () => {
    const items = thread(
      window,
      [sent(window, pm, "Wait", 2)],
      { agent: pm, entries: [tool(1, "read", 1), tool(2, "bash", 3)] },
      []
    )

    assert.deepStrictEqual(shape(items), ["tools: read", "me: Wait", "tools: bash"])
  })

  it("shows only the window's messages with the agent whose chat is open", () => {
    const messages = [sent(window, pm, "For the PM", 1), sent(pm, window, "Got it", 2)]

    assert.deepStrictEqual(shape(thread(window, messages, { agent: lead, entries: [] }, [])), [])
    assert.deepStrictEqual(shape(thread(window, messages, { agent: pm, entries: [] }, [])), [
      "me: For the PM",
      "storm-pm: Got it"
    ])
  })
})
