import { assert, describe, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import { History, Sha, deployed, drifted, kept, previous, prunable, rolledBack, strayHolders } from "./releases.ts"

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

  it.prop(
    "every enabled instance of the holder but the new one is disabled, and nothing else",
    { instances: Schema.Array(Sha), others: Schema.Array(Sha), keep: Sha },
    ({ instances, others, keep }) => {
      const enabled = [
        ...instances.map((instance) => `storm-holder@${instance}.service`),
        `storm-holder@${keep}.service`,
        ...others.map((instance) => `storm-trial-holder@${instance}.service`),
        "storm-holder.service",
        "storm.service"
      ]

      assert.deepStrictEqual(
        strayHolders(enabled, "storm-holder", keep),
        instances.filter((instance) => instance !== keep)
      )
    }
  )

  it("finds the holder left from before the first release history, which only the previous release used to cover", () => {
    const enabled = ["storm-holder@1debd21.service", "storm-holder@0b56870.service", "storm.service"]

    assert.deepStrictEqual(strayHolders(enabled, "storm-holder", sha("0b56870")), ["1debd21"])
  })

  it("a unit file is stale when it differs from the release's, is missing on either side, and fine when the same", () => {
    const same = { name: "storm.service", installed: Option.some("[Unit]"), release: Option.some("[Unit]") }

    assert.deepStrictEqual(
      drifted([
        same,
        { name: "changed.service", installed: Option.some("[Unit]"), release: Option.some("[Unit]\nX=1") },
        { name: "uninstalled.service", installed: Option.none(), release: Option.some("[Unit]") },
        { name: "not-in-release.service", installed: Option.some("[Unit]"), release: Option.none() },
        { name: "nowhere.service", installed: Option.none(), release: Option.none() }
      ]),
      ["changed.service", "uninstalled.service", "not-in-release.service", "nowhere.service"]
    )
  })
})
