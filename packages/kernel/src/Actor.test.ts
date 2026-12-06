import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Actor, nodeActor } from "./Actor.ts"
import { NodeName } from "./Ids.ts"
import { Ref } from "./Ref.ts"

describe("Actor", () => {
  it("names a node actor by its node", () => {
    const pm = NodeName.make("storm-pm")

    assert.deepStrictEqual(nodeActor(pm), { _tag: "Node", node: pm })
  })

  it.prop("round-trips through its encoded form", { actor: Actor }, ({ actor }) => {
    assert.deepStrictEqual(Schema.decodeSync(Actor)(Schema.encodeSync(Actor)(actor)), actor)
  })
})

describe("Ref", () => {
  it.prop("round-trips a ticket, doc or room reference", { ref: Ref }, ({ ref }) => {
    assert.deepStrictEqual(Schema.decodeSync(Ref)(Schema.encodeSync(Ref)(ref)), ref)
  })

  it("refuses a ticket key that is not KEY-number", () => {
    assert.isFalse(Schema.is(Ref)({ _tag: "TicketRef", key: "st-1" }))
  })
})
