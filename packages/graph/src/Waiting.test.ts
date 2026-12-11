import { assert, describe, it } from "@effect/vitest"
import { MessageId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Schema } from "effect"
import { Flow } from "./Flow.ts"
import * as Waiting from "./Waiting.ts"

const worker = NodeName.make("storm-worker")
const lead = NodeName.make("storm-lead")
const at = DateTime.makeUnsafe(0)
const idOf = (index: number) => MessageId.make(`01900000-0000-7000-8000-${String(index).padStart(12, "0")}`)

const Fate = Schema.Literals(["waiting", "opened", "dead", "resent"])

describe("Waiting", () => {
  it.prop(
    "a letter waits from when it is sent until it is opened or given up on, and a resent one waits again",
    { fates: Schema.Array(Fate).check(Schema.isMaxLength(12)) },
    ({ fates }) => {
      const flows = fates.flatMap((fate, index): ReadonlyArray<Flow> => {
        const id = idOf(index)

        const sent: Flow = Flow.cases.MessageSent.make({
          at,
          from: lead,
          to: worker,
          along: "talks",
          text: "do it",
          id
        })

        const dead: Flow = Flow.cases.MessageDeadLettered.make({
          at,
          id,
          sentAt: at,
          from: lead,
          to: worker,
          along: "talks",
          text: "do it",
          attempts: 3
        })

        if (fate === "opened") return [sent, Flow.cases.LetterOpened.make({ at, id, node: worker })]

        if (fate === "dead") return [sent, dead]

        if (fate === "resent") return [sent, dead, Flow.cases.MessageResent.make({ at, id, to: worker })]

        return [sent]
      })

      const now = flows.reduce(Waiting.step, Waiting.none)

      assert.strictEqual(
        Waiting.at(now, worker).letters,
        fates.filter((fate) => fate === "waiting" || fate === "resent").length
      )
      assert.strictEqual(Waiting.at(now, lead).letters, 0)
      assert.deepStrictEqual(
        Waiting.unopened(now).map((message) => message.id),
        fates.flatMap((fate, index) => (fate === "waiting" || fate === "resent" ? [idOf(index)] : []))
      )
    }
  )
})
