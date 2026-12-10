import { assert, describe, it } from "@effect/vitest"
import { NodeKind } from "@storm/graph/Definition.ts"
import { looks } from "./graphKinds.ts"

const drawnKinds = NodeKind.literals.filter((kind) => kind !== "Group")

describe("how each kind of node looks on the live graph", () => {
  it("names every drawn kind differently and gives it an icon", () => {
    const captions = drawnKinds.map((kind) => looks[kind].caption)

    assert.strictEqual(new Set(captions).size, drawnKinds.length)
    assert.isTrue(drawnKinds.every((kind) => looks[kind].icon.length > 0))
  })

  it("draws the primitives Storm is built from in shapes of their own", () => {
    const primitives = (["Agent", "Human", "Terminal", "Queue", "Schedule", "Channel", "Machine"] as const).map(
      (kind) => looks[kind].shape
    )

    assert.strictEqual(new Set(primitives).size, primitives.length)
  })
})
