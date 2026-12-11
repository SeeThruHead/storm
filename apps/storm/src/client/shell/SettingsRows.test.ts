import { assert, describe, it } from "@effect/vitest"
import { Level, Mapping, Placement } from "@storm/graph/Definition.ts"
import { Schema } from "effect"
import { fieldName, notPlaced, remapped, ruleText } from "./SettingsRows.ts"

const As = Placement.fields.as

describe("SettingsRows", () => {
  it.prop("saving the form untouched gives back the same mapping", { mapping: Mapping }, ({ mapping }) => {
    assert.deepStrictEqual(remapped(mapping, {}), mapping)
  })

  it.prop(
    "a picked placement lands on its own rule and area, and every other placement is kept",
    { mapping: Mapping, at: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 5 })), as: As },
    ({ mapping, at, as }) => {
      const next = remapped(mapping, { [fieldName(at, "sidebar")]: as })

      mapping.rules.forEach((rule, index) => {
        const after = next.rules[index]
        assert.deepStrictEqual(after?.place.strip, rule.place.strip)
        assert.deepStrictEqual(after?.when, rule.when)

        if (index === at) assert.strictEqual(after?.place.sidebar?.as, as)

        if (index !== at) assert.deepStrictEqual(after?.place.sidebar, rule.place.sidebar)
      })
    }
  )

  it("keeps a placement's extras when the same placement is picked again, and drops them for another", () => {
    const mapping = Mapping.make({
      name: "default",
      rules: [{ when: {}, place: { sidebar: { as: "rollup", rollup: "running" } } }]
    })

    assert.deepStrictEqual(remapped(mapping, { [fieldName(0, "sidebar")]: "rollup" }), mapping)
    assert.deepStrictEqual(remapped(mapping, { [fieldName(0, "sidebar")]: "hidden" }).rules[0]?.place, {
      sidebar: { as: "hidden" }
    })
  })

  it("not placed removes the area, and an unknown value leaves the rule as it was", () => {
    const mapping = Mapping.make({ name: "default", rules: [{ when: {}, place: { strip: { as: "card" } } }] })

    assert.deepStrictEqual(remapped(mapping, { [fieldName(0, "strip")]: notPlaced }).rules[0]?.place, {})
    assert.deepStrictEqual(remapped(mapping, { [fieldName(0, "strip")]: "sideways" }), mapping)
  })

  it("reads a rule as a sentence", () => {
    assert.strictEqual(ruleText({ when: { level: Level.make("slice") }, place: {} }), "Nodes that are a team")
    assert.strictEqual(
      ruleText({ when: { kind: ["Agent", "Terminal"], under: Level.make("slice") }, place: {} }),
      "Agents, terminals inside a team"
    )
    assert.strictEqual(
      ruleText({ when: { kind: ["Human", "Pool"], under: Level.make("slice") }, place: {} }),
      "People, pools of agents inside a team"
    )
  })
})
