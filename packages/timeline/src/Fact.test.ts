import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Fact, FactFilter, matches, newestFirst } from "./Fact.ts"

const Facts = Schema.Array(Fact)

const fieldsOf = (filter: FactFilter): ReadonlyArray<FactFilter> =>
  [
    filter.kinds === undefined ? undefined : { kinds: filter.kinds },
    filter.slice === undefined ? undefined : { slice: filter.slice },
    filter.actor === undefined ? undefined : { actor: filter.actor },
    filter.since === undefined ? undefined : { since: filter.since }
  ].filter((field) => field !== undefined)

describe("FactFilter", () => {
  it.prop("the empty filter keeps every fact", { facts: Facts }, ({ facts }) => {
    assert.deepStrictEqual(facts.filter(matches({})), facts)
  })

  it.prop(
    "a filter keeps exactly the facts every one of its fields keeps, so narrowing never widens",
    { facts: Facts, filter: FactFilter },
    ({ facts, filter }) => {
      const byFields = fieldsOf(filter).reduce((kept, field) => kept.filter(matches(field)), facts)

      assert.deepStrictEqual(facts.filter(matches(filter)), byFields)
    }
  )

  it.prop("newestFirst orders by time without losing or adding facts", { facts: Facts }, ({ facts }) => {
    const ordered = newestFirst(facts)

    assert.strictEqual(ordered.length, facts.length)
    assert.isTrue(
      ordered.every(
        (fact, index) => index === 0 || (ordered[index - 1]?.at.epochMilliseconds ?? 0) >= fact.at.epochMilliseconds
      )
    )
    assert.isTrue(facts.every((fact) => ordered.includes(fact)))
  })
})
