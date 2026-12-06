import { assert, describe, it } from "@effect/vitest"
import { FactId, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Option, Schema } from "effect"
import type { StoredFact } from "@storm/primitives/Fact.ts"
import { Seq } from "@storm/primitives/Fact.ts"
import { Mapping } from "./Definition.ts"
import { Edit } from "./Edit.ts"
import { EditMade, MappingSet, editKind, editMadeKind, editOf, mappingOf, mappingSetKind } from "./GraphFacts.ts"

const shane = { _tag: "Node", node: NodeName.make("shane") } as const

const stored = (at: number, kind: StoredFact["kind"], data: Schema.Json): StoredFact => ({
  id: FactId.make(`01900000-0000-7000-8000-${String(at).padStart(12, "0")}`),
  at: DateTime.makeUnsafe(at * 1000),
  seq: Seq.make(at + 1),
  kind,
  data
})

const encodeEdit = Schema.encodeSync(Schema.toCodecJson(Edit))
const encodeMade = Schema.encodeSync(Schema.toCodecJson(EditMade))
const encodeSet = Schema.encodeSync(Schema.toCodecJson(MappingSet))

describe("GraphFacts", () => {
  it.prop(
    "edits come back in log order whether they were logged the old way or with who made them",
    { edits: Schema.Array(Schema.Struct({ edit: Edit, old: Schema.Boolean })).check(Schema.isMaxLength(10)) },
    ({ edits }) => {
      const facts = edits.map(({ edit, old }, at) =>
        old ? stored(at, editKind, encodeEdit(edit)) : stored(at, editMadeKind, encodeMade({ edit, by: shane }))
      )

      assert.deepStrictEqual(
        facts.flatMap((fact) => Option.toArray(editOf(fact))),
        edits.map(({ edit }) => edit)
      )
    }
  )

  it.prop(
    "a mapping fact gives back the mapping it set, and nothing else is read as a mapping",
    { mapping: Mapping, edit: Edit },
    ({ mapping, edit }) => {
      assert.deepStrictEqual(
        mappingOf(stored(0, mappingSetKind, encodeSet({ mapping, by: shane }))),
        Option.some(mapping)
      )
      assert.isTrue(Option.isNone(mappingOf(stored(1, editMadeKind, encodeMade({ edit, by: shane })))))
    }
  )
})
