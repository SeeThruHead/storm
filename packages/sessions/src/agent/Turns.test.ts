import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Option, Schema } from "effect"
import * as Turns from "./Turns.ts"

describe("Turns", () => {
  it.prop(
    "reads back exactly who sent a prompt, who typed it, what they said and whether it came again",
    { from: NodeName, text: Schema.String, again: Schema.Boolean, by: Schema.optionalKey(NodeName) },
    (said) => {
      assert.deepStrictEqual(Turns.heard(Turns.prompt(said)), Option.some(said))
    }
  )

  it.prop("leaves text that is not a delivered message alone", { text: Schema.String }, ({ text }) => {
    assert.isTrue(Option.isNone(Turns.heard(`Shane said: ${text}`)))
  })
})
