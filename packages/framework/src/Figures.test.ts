import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import * as Figures from "./Figures.ts"

const Samples = Schema.Array(Figures.Sample)

const rpcAt = (p95: number): Figures.Figure => ({
  kind: "rpc",
  name: "SendFromWindow",
  count: 20,
  p50: 1,
  p95,
  max: p95
})

describe("Figures", () => {
  it.prop(
    "orders each figure as p50, then p95, then max, all from what was measured",
    { samples: Samples },
    ({ samples }) => {
      const shown = Figures.figures(samples.reduce(Figures.step, Figures.empty))

      shown.forEach((figure) => {
        const measured = samples
          .filter((sample) => sample.kind === figure.kind && sample.name === figure.name)
          .map((sample) => sample.millis)

        assert.isTrue(figure.p50 <= figure.p95 && figure.p95 <= figure.max)
        assert.isTrue(measured.includes(figure.p50) && measured.includes(figure.p95))
        assert.strictEqual(figure.max, Math.max(...measured.slice(-Figures.kept)))
      })
    }
  )

  it.prop(
    "keeps one figure per kind and name, counting at most the last few samples",
    { samples: Samples },
    ({ samples }) => {
      const shown = Figures.figures(samples.reduce(Figures.step, Figures.empty))
      const names = new Set(samples.map((sample) => `${sample.kind}:${sample.name}`))

      assert.strictEqual(shown.length, names.size)
      shown.forEach((figure) => {
        const seen = samples.filter((sample) => sample.kind === figure.kind && sample.name === figure.name).length
        assert.strictEqual(figure.count, Math.min(seen, Figures.kept))
      })
    }
  )

  it("is over budget only when its p95 passes the budget for its kind", () => {
    assert.isFalse(Figures.isOver(rpcAt(Figures.budgets.rpc)))
    assert.isTrue(Figures.isOver(rpcAt(Figures.budgets.rpc + 1)))
  })
})

describe("judging figures against their budgets", () => {
  it.prop(
    "a figure fails only when it has enough samples and its p95 is over its kind's budget",
    { figures: Schema.Array(Figures.Figure) },
    ({ figures }) => {
      const over = Figures.overBudget(figures)

      figures.forEach((figure) => {
        const fails = figure.count >= Figures.fewestToJudge && figure.p95 > Figures.budgets[figure.kind]
        assert.strictEqual(over.includes(figure), fails)
      })
    }
  )

  it("reports a slow figure with too few samples without failing it, and fails it once there are enough", () => {
    const few = { ...rpcAt(900), count: Figures.fewestToJudge - 1 }
    const enough = { ...rpcAt(900), count: Figures.fewestToJudge }

    assert.deepStrictEqual(Figures.overBudget([few, enough]), [enough])
    assert.strictEqual(
      Figures.reportLine(few),
      "rpc SendFromWindow: p95 900 ms of 250 ms over 19 samples, too few to judge"
    )
    assert.strictEqual(Figures.reportLine(enough), "rpc SendFromWindow: p95 900 ms of 250 ms over 20 samples, over")
  })
})

describe("pooling raw samples", () => {
  it.prop(
    "a pooled figure counts every sample of its kind and name, with no cap on how many",
    { samples: Samples },
    ({ samples }) => {
      const shown = Figures.pooled(samples)

      assert.strictEqual(
        shown.reduce((total, figure) => total + figure.count, 0),
        samples.length
      )
      shown.forEach((figure) => {
        const measured = samples
          .filter((sample) => sample.kind === figure.kind && sample.name === figure.name)
          .map((sample) => sample.millis)

        assert.strictEqual(figure.count, measured.length)
        assert.strictEqual(figure.max, Math.max(...measured))
      })
    }
  )

  it.prop(
    "pooling two Storms' samples gives the same figures as pooling them as one list",
    { first: Samples, second: Samples },
    ({ first, second }) => {
      assert.deepStrictEqual(Figures.pooled([...first, ...second]), Figures.pooled([...second, ...first]))
    }
  )
})

describe("the sample log", () => {
  it.prop(
    "asking from a point gives every sample logged since it, and the point to ask from next",
    { before: Samples, after: Samples },
    ({ before, after }) => {
      const middle = before.reduce(Figures.logged, Figures.emptyLog)
      const end = after.reduce(Figures.logged, middle)

      assert.deepStrictEqual(Figures.samplesFrom(end, middle.next), { samples: after, next: end.next, inFlight: [] })
      assert.deepStrictEqual(Figures.samplesFrom(end, 0).samples, [...before, ...after])
    }
  )

  it("holds only the latest samples, so a long-running server's log stays bounded", () => {
    const sample: Figures.Sample = { kind: "rpc", name: "ListTerminals", millis: 1 }
    const log = Array.from({ length: Figures.keptSamples + 5 }, () => sample).reduce(Figures.logged, Figures.emptyLog)

    assert.strictEqual(log.next, Figures.keptSamples + 5)
    assert.strictEqual(Figures.samplesFrom(log, 0).samples.length, Figures.keptSamples)
  })
})
