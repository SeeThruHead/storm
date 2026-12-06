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
