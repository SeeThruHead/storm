import { assert, describe, it } from "@effect/vitest"
import { FactId } from "@storm/kernel/Ids.ts"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { Seq } from "@storm/primitives/Fact.ts"
import { DateTime, Schema } from "effect"
import { startingGraph } from "./Definition.ts"
import { editKind, graphOf } from "./Network.ts"

const edited = (data: Schema.Json): StoredFact => ({
  id: Schema.decodeSync(FactId)("0190a000-0000-7000-8000-000000000001"),
  at: DateTime.makeUnsafe(0),
  kind: editKind,
  data,
  seq: Seq.make(1)
})

const cut = { _tag: "Cut", edge: { kind: "talks", from: "storm-window", to: "storm-pm" } }

describe("which graph an edit was made on", () => {
  it("reads an edit logged before edits were keyed as made on the starting graph", () => {
    assert.strictEqual(graphOf(edited(cut)), startingGraph)
  })

  it("reads the graph an edit names", () => {
    assert.strictEqual(graphOf(edited({ ...cut, graph: "storm-team" })), "storm-team")
  })
})
