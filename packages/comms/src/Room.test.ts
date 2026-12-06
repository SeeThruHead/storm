import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { woken } from "./Room.ts"

const Members = Schema.Array(NodeName)
const Words = Schema.Array(Schema.String.check(Schema.isPattern(/^[A-Za-z ,.:!?]*$/)))

describe("woken", () => {
  it.prop(
    "wakes only members, and only those whose name appears in the text",
    { members: Members, text: Schema.String },
    ({ members, text }) => {
      const woke = woken(text, members)

      assert.isTrue(woke.every((name) => members.includes(name) && text.toLowerCase().includes(name)))
    }
  )

  it.prop(
    "wakes every member named in the text, however the words around the names are punctuated",
    { members: Members, filler: Words },
    ({ members, filler }) => {
      const text = members.map((name, index) => `${filler[index] ?? ""} @${name},`).join(" ")

      assert.deepStrictEqual(woken(text, members), members)
    }
  )

  it("does not wake a member whose name is only part of a longer name", () => {
    const members = [NodeName.make("storm-worker-1"), NodeName.make("storm-worker")]

    assert.deepStrictEqual(woken("storm-worker-1, ST-131 is yours", members), [NodeName.make("storm-worker-1")])
  })
})
