import { assert, describe, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import { History, Sha, deployed, kept, previous, prunable, rolledBack } from "./releases.ts"

const sha = (text: string) => Sha.make(text)

const Distinct = History.check(Schema.makeFilter((all) => new Set(all).size === all.length))

describe("releases", () => {
  it.prop("a deploy puts the release last, once", { history: History, next: Sha }, ({ history, next }) => {
    const after = deployed(history, next)

    assert.strictEqual(after.at(-1), next)
    assert.strictEqual(after.filter((past) => past === next).length, 1)
    assert.deepStrictEqual(
      after.slice(0, -1),
      history.filter((past) => past !== next)
    )
  })

  it.prop(
    "rolling back from the newest release lands on the one deployed before it",
    { history: Distinct, next: Sha },
    ({ history, next }) => {
      const after = deployed(history, next)

      assert.deepStrictEqual(
        previous(after, next),
        Option.fromNullishOr(history.filter((past) => past !== next).at(-1))
      )
    }
  )

  it("a release rolled back from is never rolled back to", () => {
    const history = rolledBack([sha("aaaaaaa"), sha("bbbbbbb")], sha("bbbbbbb"))
    const later = deployed(history, sha("ccccccc"))

    assert.deepStrictEqual(previous(later, sha("ccccccc")), Option.some(sha("aaaaaaa")))
  })

  it("there is nothing to roll back to before the first release, or from one the history never saw", () => {
    assert.deepStrictEqual(previous([sha("aaaaaaa")], sha("aaaaaaa")), Option.none())
    assert.deepStrictEqual(previous([sha("aaaaaaa")], sha("fffffff")), Option.none())
  })

  it.prop(
    "pruning keeps the last releases, the current one and any with a running holder, and removes the rest",
    { history: Distinct, extra: Schema.Array(Sha), current: Schema.Option(Sha), running: Schema.Array(Sha) },
    ({ history, extra, current, running }) => {
      const present = [...new Set([...history, ...extra])]
      const removed = new Set(prunable(history, present, current, running))
      const keep = new Set<string>([...history.slice(-kept), ...Option.toArray(current), ...running])

      present.forEach((name) => assert.strictEqual(removed.has(name), !keep.has(name)))
    }
  )
})
