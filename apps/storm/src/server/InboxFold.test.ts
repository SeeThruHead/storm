import { assert, describe, it } from "@effect/vitest"
import { Definition } from "@storm/graph/Definition.ts"
import { flowKind } from "@storm/graph/Flow.ts"
import { FactId } from "@storm/kernel/Ids.ts"
import type { NewFact } from "@storm/primitives/Fact.ts"
import { DateTime, Option, Schema } from "effect"
import { askFactKinds } from "@storm/sessions/agent/Asks.ts"
import { inboxDone, inboxRead, inboxReopened, inboxSnoozed, listed, noItems, seenIn, step } from "./InboxFold.ts"

const definition = Schema.decodeSync(Definition)({
  nodes: {
    shane: { _tag: "Human", display: "Shane" },
    storm: { _tag: "Group", display: "Storm", level: "slice", boundary: "home" },
    "storm-window": { _tag: "Window", in: "storm", owner: "shane" },
    "storm-pm": { _tag: "Agent", in: "storm", role: "pm" },
    "storm-lead": { _tag: "Agent", in: "storm", role: "lead" }
  },
  edges: []
})

const seen = Option.getOrThrow(seenIn(definition))

const window = "storm-window"

const Who = Schema.Literals([window, "storm-pm", "storm-lead"])

const Send = Schema.TaggedStruct("Send", { from: Who, to: Who, mention: Schema.Boolean })

const Mark = Schema.TaggedStruct("Mark", {
  how: Schema.Literals(["read", "done", "snooze", "reopen"]),
  back: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 6 }))
})

const Events = Schema.Array(Schema.Union([Send, Mark])).check(Schema.isMaxLength(30))

type Event = (typeof Events.Type)[number]

const idAt = (at: number) => FactId.make(`01900000-0000-7000-8000-${String(at).padStart(12, "0")}`)

const entryAt = (at: number) => `01900000-0000-7000-9000-${String(at).padStart(12, "0")}`

const timeAt = (at: number) => DateTime.makeUnsafe(1_800_000_000_000 + at * 1000)

const kinds = { read: inboxRead, done: inboxDone, snooze: inboxSnoozed, reopen: inboxReopened } as const

const factOf = (event: Event, at: number): NewFact => {
  if (Schema.is(Send)(event)) {
    const text = event.mention ? `@Shane look at ${at}` : `note ${at}`

    return {
      id: idAt(at),
      at: timeAt(at),
      kind: flowKind,
      data: {
        _tag: "MessageSent",
        at: DateTime.formatIso(timeAt(at)),
        from: event.from,
        to: event.to,
        along: "talks",
        text
      }
    }
  }

  const item = idAt(Math.max(0, at - event.back))
  const data = event.how === "snooze" ? { item, until: DateTime.formatIso(timeAt(at + 3600)) } : { item }

  return { id: idAt(1000 + at), at: timeAt(at), kind: kinds[event.how], data }
}

const raises = (event: Event): boolean =>
  Schema.is(Send)(event) && event.from !== window && (event.to === window || event.mention)

const folded = (events: ReadonlyArray<Event>) => listed(events.map(factOf).reduce(step(seen), noItems))

const marksOn = (events: ReadonlyArray<Event>, target: number) =>
  events.flatMap((event, at) => (Schema.is(Mark)(event) && Math.max(0, at - event.back) === target ? [event.how] : []))

const expectedState = (marks: ReadonlyArray<string>): string => {
  const last = marks.filter((how) => how !== "read").at(-1)

  if (last === "done") return "Done"

  if (last === "snooze") return "Snoozed"

  return "Open"
}

describe("InboxFold", () => {
  it.prop(
    "an item is raised for each message to Shane's window or mentioning him, never for his own, keyed by its fact",
    { events: Events },
    ({ events }) => {
      const expected = events.flatMap((event, at): ReadonlyArray<string> => (raises(event) ? [idAt(at)] : []))

      assert.deepStrictEqual(
        folded(events)
          .map((item) => item.id)
          .toSorted(),
        expected.toSorted()
      )
    }
  )

  it.prop(
    "an item's state is its last done, snooze or reopen, and it is read once any read names it",
    { events: Events },
    ({ events }) => {
      folded(events).forEach((item) => {
        const target = events.findIndex((_, at) => String(idAt(at)) === String(item.id))
        const marks = marksOn(events, target)

        assert.strictEqual(item.state._tag, expectedState(marks))
        assert.strictEqual(item.read, marks.includes("read"))
      })
    }
  )

  it("a message to the window is a result from its sender, and a mention elsewhere is a mention", () => {
    const [mention, result] = folded([
      { _tag: "Send", from: "storm-pm", to: window, mention: false },
      { _tag: "Send", from: "storm-lead", to: "storm-pm", mention: true }
    ])

    assert.deepStrictEqual(
      [result?.kind, result?.from, result?.slice, mention?.kind, mention?.from],
      ["result", { _tag: "Node", node: "storm-pm" }, "storm", "mention", { _tag: "Node", node: "storm-lead" }]
    )
  })

  it.prop(
    "an ask is open until it is answered, stored or expires, then it is done without Shane marking it",
    {
      asks: Schema.Array(
        Schema.Struct({
          secret: Schema.Boolean,
          settled: Schema.Literals(["no", "Answered", "SecretStored", "AskExpired"])
        })
      ).check(Schema.isMaxLength(8))
    },
    ({ asks }) => {
      const raisedFacts = asks.map((ask, at): NewFact => ({
        id: idAt(at),
        at: timeAt(at),
        kind: ask.secret ? askFactKinds.SecretAsked : askFactKinds.Question,
        data: {
          agent: "storm-pm",
          entry: ask.secret
            ? {
                _tag: "SecretAsked",
                id: entryAt(at),
                at: DateTime.formatIso(timeAt(at)),
                name: "token",
                reason: "deploy",
                path: "/run/token"
              }
            : {
                _tag: "Question",
                id: entryAt(at),
                at: DateTime.formatIso(timeAt(at)),
                question: `Which ${at}?`,
                options: []
              }
        }
      }))

      const settleFacts = asks.flatMap((ask, at): ReadonlyArray<NewFact> => {
        if (ask.settled === "no") return []

        const named = {
          Answered: { question: entryAt(at), answer: "yes" },
          SecretStored: { request: entryAt(at) },
          AskExpired: { ask: entryAt(at) }
        }[ask.settled]

        return [
          {
            id: idAt(100 + at),
            at: timeAt(100 + at),
            kind: askFactKinds[ask.settled],
            data: {
              agent: "storm-pm",
              entry: { _tag: ask.settled, id: entryAt(100 + at), at: DateTime.formatIso(timeAt(100 + at)), ...named }
            }
          }
        ]
      })

      const items = listed([...raisedFacts, ...settleFacts].reduce(step(seen), noItems))

      assert.strictEqual(items.length, asks.length)
      items.forEach((item) => {
        const at = asks.findIndex((_, index) => entryAt(index) === String(item.id))
        assert.strictEqual(item.kind, "ask")
        assert.strictEqual(item.state._tag, asks[at]?.settled === "no" ? "Open" : "Done")
      })
    }
  )
})
