import { assert, describe, it } from "@effect/vitest"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { ActionKey, EntryId, MessageId, NodeName } from "@storm/kernel/Ids.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { DateTime, Schema } from "effect"
import { thread } from "./Thread.ts"
import type { ChatItem, MessageSent, Said } from "./Thread.ts"

const window = Schema.decodeSync(NodeName)("storm-window")
const pm = Schema.decodeSync(NodeName)("storm-pm")
const lead = Schema.decodeSync(NodeName)("storm-lead")

const at = (second: number) => DateTime.makeUnsafe(second * 1000)

const entryId = (n: number) => Schema.decodeSync(EntryId)(`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`)

const messageId = (n: number) => Schema.decodeSync(MessageId)(`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`)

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

const detailsOf = (item: Said): string =>
  item.details === null
    ? ""
    : ` [${[...item.details.calls.map((call) => call.tool), ...item.details.notes.map((note) => `note: ${note}`)].join("; ")}]`

const shape = (items: ReadonlyArray<ChatItem>): ReadonlyArray<string> =>
  items.map((item) => {
    if (item._tag === "Said") return `${item.mine ? "me" : item.who}: ${item.text}${detailsOf(item)}`
    if (item._tag === "Tools") return `tools: ${item.calls.map((call) => call.tool).join(", ")}`
    if (item._tag === "Ask") return `asks: ${item.question} -> ${item.answer ?? "unanswered"}`
    if (item._tag === "Secret") return `secret: ${item.name} ${item.stored ? "stored" : "wanted"}`
    if (item._tag === "Chatter")
      return `chatter: ${item.lines.map((line) => `${line.from}>${line.to} ${line.text}`).join(" | ")}`
    if (item._tag === "Picture") return `picture: ${item.caption} ${item.src}`
    return `sending: ${item.text}`
  })

describe("thread", () => {
  it("puts the leader's turns and the window's messages in time order, folding tool calls that run together", () => {
    const items = thread(
      window,
      [sent(window, pm, "Plan it", 1), sent(pm, window, "Got it", 5), sent(pm, lead, "Not for Shane", 6)],
      {
        agent: pm,
        session: null,
        entries: [
          { _tag: "UserTurn", id: entryId(1), at: at(2), text: "Plan it" },
          tool(2, "read", 3),
          tool(3, "bash", 4),
          { _tag: "AgentTurn", id: entryId(4), at: at(7), text: "Here is the plan" }
        ]
      },
      [
        {
          key: Schema.decodeSync(ActionKey)("0190a000-0000-7000-8000-000000000001"),
          text: "And the rail",
          failed: null
        }
      ]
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
      { agent: pm, session: null, entries: [tool(1, "read", 1), tool(2, "bash", 3)] },
      []
    )

    assert.deepStrictEqual(shape(items), ["tools: read", "me: Wait", "tools: bash"])
  })

  it("shows only the window's messages with the agent whose chat is open", () => {
    const messages = [sent(window, pm, "For the PM", 1), sent(pm, window, "Got it", 2)]

    assert.deepStrictEqual(shape(thread(window, messages, { agent: lead, session: null, entries: [] }, [])), [])
    assert.deepStrictEqual(shape(thread(window, messages, { agent: pm, session: null, entries: [] }, [])), [
      "me: For the PM",
      "storm-pm: Got it"
    ])
  })

  it("keeps Shane's message after a reload, from the turn that delivered it", () => {
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "UserTurn", id: entryId(1), at: at(1), text: "storm-window: Are you there?" },
      { _tag: "UserTurn", id: entryId(2), at: at(2), text: "storm-window (again): Are you there?" },
      { _tag: "UserTurn", id: entryId(3), at: at(3), text: "storm-lead: Status?" },
      { _tag: "UserTurn", id: entryId(4), at: at(4), text: "Write the brief for slices: keep it short" }
    ]

    assert.deepStrictEqual(shape(thread(window, [], { agent: pm, session: null, entries }, [])), [
      "me: Are you there?",
      "chatter: storm-lead>storm-pm Status?"
    ])
  })

  it("shows a message an agent typed into the window as that agent, live and after a reload, never as Shane", () => {
    const typed = { ...sent(window, pm, "Testing the chat", 1), sender: NodeActor.make({ node: lead }) }
    const byShane = { ...sent(window, pm, "Thanks", 2), sender: owner }
    const later = { ...sent(window, pm, "After the reload", 3), sender: NodeActor.make({ node: lead }) }
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "UserTurn", id: entryId(1), at: at(4), text: "storm-window (typed by storm-lead): After the reload" }
    ]

    assert.deepStrictEqual(shape(thread(window, [typed, byShane, later], { agent: pm, session: null, entries }, [])), [
      "storm-lead: Testing the chat",
      "me: Thanks",
      "storm-lead: After the reload"
    ])
  })

  it("places my messages where I sent them, not where the agent took them in", () => {
    const messages = [sent(window, pm, "first", 1), sent(window, pm, "second", 2), sent(window, pm, "third", 3)]
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "UserTurn", id: entryId(1), at: at(1), text: "storm-window: first" },
      { _tag: "AgentTurn", id: entryId(2), at: at(4), text: "Busy with the first" },
      { _tag: "UserTurn", id: entryId(3), at: at(5), text: "storm-window: second" },
      { _tag: "UserTurn", id: entryId(4), at: at(5), text: "storm-window: third" }
    ]

    assert.deepStrictEqual(shape(thread(window, messages, { agent: pm, session: null, entries }, [])), [
      "me: first",
      "me: second",
      "me: third",
      "storm-pm: Busy with the first"
    ])
  })

  it("shows a message once when both the flow and the transcript have it", () => {
    const messages = [sent(window, pm, "ok", 1), sent(window, pm, "ok", 5), sent(pm, window, "Hello", 3)]
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "UserTurn", id: entryId(1), at: at(2), text: "storm-window: ok" },
      {
        _tag: "ToolCall",
        id: entryId(2),
        at: at(3),
        tool: "tell_storm_window",
        summary: '{"text":"Hello"}'
      }
    ]

    assert.deepStrictEqual(shape(thread(window, messages, { agent: pm, session: null, entries }, [])), [
      "me: ok",
      "storm-pm: Hello [tell_storm_window]",
      "me: ok"
    ])
  })

  it("shows what the agent told the window as its message, with the tool call inside it", () => {
    const entries: ReadonlyArray<TranscriptEntry> = [
      tool(1, "read", 1),
      { _tag: "ToolCall", id: entryId(2), at: at(2), tool: "tell_storm_window", summary: '{"text":"Loud and clear"}' }
    ]

    assert.deepStrictEqual(shape(thread(window, [], { agent: pm, session: null, entries }, [])), [
      "tools: read",
      "storm-pm: Loud and clear [tell_storm_window]"
    ])
  })

  it("shows a question with its answer and a secret request as stored once the transcript says so", () => {
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "Question", id: entryId(1), at: at(1), question: "Rail or composer?", options: ["Rail", "Composer"] },
      { _tag: "SecretAsked", id: entryId(2), at: at(2), name: "Gitea token", reason: "to open PRs", path: "shared/x" },
      { _tag: "Answered", id: entryId(3), at: at(3), question: entryId(1), answer: "Composer" }
    ]
    const stored: ReadonlyArray<TranscriptEntry> = [
      ...entries,
      { _tag: "SecretStored", id: entryId(4), at: at(4), request: entryId(2) }
    ]

    assert.deepStrictEqual(shape(thread(window, [], { agent: pm, session: null, entries }, [])), [
      "asks: Rail or composer? -> Composer",
      "secret: Gitea token wanted"
    ])
    assert.deepStrictEqual(shape(thread(window, [], { agent: pm, session: null, entries: stored }, [])), [
      "asks: Rail or composer? -> Composer",
      "secret: Gitea token stored"
    ])
  })

  it("marks a question the agent stopped waiting for as expired, and hides the ask tool calls behind it", () => {
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "ToolCall", id: entryId(1), at: at(1), tool: "ask", summary: '{"question":"Ship it today?"}' },
      { _tag: "Question", id: entryId(2), at: at(1), question: "Ship it today?", options: ["Yes", "No"] },
      { _tag: "ToolCall", id: entryId(3), at: at(2), tool: "ask_secret", summary: '{"name":"gitea_token"}' },
      { _tag: "Question", id: entryId(4), at: at(3), question: "Still open?", options: [] },
      { _tag: "AskExpired", id: entryId(5), at: at(4), ask: entryId(2) }
    ]
    const items = thread(window, [], { agent: pm, session: null, entries }, [])

    assert.deepStrictEqual(
      items.flatMap((item) => (item._tag === "Ask" ? [[item.question, item.expired]] : [[item._tag]])),
      [
        ["Ship it today?", true],
        ["Still open?", false]
      ]
    )
  })

  it("folds the leader's talk with other agents into one item, apart from what it tells Shane", () => {
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "ToolCall", id: entryId(1), at: at(1), tool: "tell_storm_lead", summary: '{"text":"Take sto-toui"}' },
      { _tag: "UserTurn", id: entryId(2), at: at(2), text: "storm-lead: On it" },
      { _tag: "UserTurn", id: entryId(3), at: at(3), text: "storm-lead (again): On it" },
      { _tag: "ToolCall", id: entryId(4), at: at(4), tool: "tell_storm_window", summary: '{"text":"The lead has it"}' },
      { _tag: "UserTurn", id: entryId(5), at: at(5), text: "storm-lead: Pushed" }
    ]

    assert.deepStrictEqual(shape(thread(window, [], { agent: pm, session: null, entries }, [])), [
      "chatter: storm-pm>storm-lead Take sto-toui | storm-lead>storm-pm On it",
      "storm-pm: The lead has it [tell_storm_window]",
      "chatter: storm-lead>storm-pm Pushed"
    ])
  })

  it("folds only the closing text of the turn that sent, and keeps working text and later turns", () => {
    const told = (n: number, text: string): TranscriptEntry => ({
      _tag: "ToolCall",
      id: entryId(n),
      at: at(n),
      tool: "tell_storm_window",
      summary: JSON.stringify({ text })
    })
    const turn = (n: number, text: string): TranscriptEntry => ({ _tag: "AgentTurn", id: entryId(n), at: at(n), text })
    const entries: ReadonlyArray<TranscriptEntry> = [
      told(1, "Works end to end"),
      turn(2, "I replied to storm-window with the line."),
      { _tag: "Answered", id: entryId(9), at: at(2), question: entryId(99), answer: "Yes" },
      { _tag: "UserTurn", id: entryId(3), at: at(3), text: "storm-window: Now the rail?" },
      turn(4, "The rail is a bigger job; reading the code first."),
      told(5, "On it"),
      turn(6, "Looking at Rail.tsx, the marks come from prompt ids."),
      tool(7, "bash", 7),
      turn(8, "The rail plan is ready.")
    ]

    assert.deepStrictEqual(shape(thread(window, [], { agent: pm, session: null, entries }, [])), [
      "storm-pm: Works end to end [tell_storm_window; note: I replied to storm-window with the line.]",
      "me: Now the rail?",
      "storm-pm: The rail is a bigger job; reading the code first.",
      "storm-pm: On it [tell_storm_window]",
      "storm-pm: Looking at Rail.tsx, the marks come from prompt ids.",
      "tools: bash",
      "storm-pm: The rail plan is ready."
    ])
  })

  it("shows an image the agent shared as a picture from that agent", () => {
    const entries: ReadonlyArray<TranscriptEntry> = [
      { _tag: "Image", id: entryId(1), at: at(1), caption: "Chat sketch", src: "data:image/png;base64,AA" }
    ]

    const items = thread(window, [], { agent: pm, session: null, entries }, [])

    assert.deepStrictEqual(shape(items), ["picture: Chat sketch data:image/png;base64,AA"])
    assert.strictEqual(items[0]?._tag === "Picture" ? items[0].who : null, pm)
  })
})

const sentAs = (message: MessageSent, n: number): MessageSent => ({ ...message, id: messageId(n) })

const toldAs = (n: number, text: string, message: number): TranscriptEntry => ({
  _tag: "ToolCall",
  id: entryId(n),
  at: at(n),
  tool: "tell_storm_window",
  summary: JSON.stringify({ text }),
  message: messageId(message)
})

describe("pairing live messages with the transcript", () => {
  it("the same words sent twice are two messages, and so are two replies that read the same", () => {
    const messages = [
      sentAs(sent(window, pm, "Same again", 1), 1),
      sentAs(sent(pm, window, "Got it: Same again", 2), 2),
      sentAs(sent(window, pm, "Same again", 3), 3),
      sentAs(sent(pm, window, "Got it: Same again", 4), 4)
    ]

    assert.deepStrictEqual(shape(thread(window, messages, { agent: pm, session: null, entries: [] }, [])), [
      "me: Same again",
      "storm-pm: Got it: Same again",
      "me: Same again",
      "storm-pm: Got it: Same again"
    ])
  })

  it("a reply the transcript holds by id shows once, and a reply with the same words it does not hold still shows", () => {
    const messages = [sentAs(sent(pm, window, "Got it", 2), 2), sentAs(sent(pm, window, "Got it", 6), 6)]
    const entries = [toldAs(5, "Got it", 6)]

    assert.deepStrictEqual(shape(thread(window, messages, { agent: pm, session: null, entries }, [])), [
      "storm-pm: Got it",
      "storm-pm: Got it [tell_storm_window]"
    ])
  })
})
