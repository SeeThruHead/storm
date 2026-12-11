import { assert, describe, it } from "@effect/vitest"
import { Definition, Node, Role } from "@storm/graph/Definition.ts"
import { WaitingAt } from "@storm/graph/Waiting.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Result, Schema } from "effect"
import { addition, change, connection, fieldsOf, listed, moved, reasonsToAsk } from "./GraphEditing.ts"

const worker = NodeName.make("storm-worker")

describe("GraphEditing", () => {
  it.prop(
    "asks before removing exactly when something is waiting, and names how many in words",
    { waiting: WaitingAt },
    ({ waiting }) => {
      const reasons = reasonsToAsk(worker, waiting, undefined)

      assert.strictEqual(reasons.length, (waiting.letters > 0 ? 1 : 0) + (waiting.items > 0 ? 1 : 0))

      if (waiting.letters === 1) assert.include(reasons, "storm-worker has 1 letter waiting")

      if (waiting.letters > 1) assert.include(reasons, `storm-worker has ${waiting.letters} letters waiting`)
    }
  )

  it("asks before removing an agent that is working, even with nothing waiting", () => {
    const at = DateTime.makeUnsafe("2026-12-06T12:00:00Z")

    const reasons = reasonsToAsk(
      worker,
      { letters: 0, items: 0 },
      { agent: worker, state: "working", note: "", since: at }
    )

    assert.deepStrictEqual(reasons, ["storm-worker is working right now"])
  })

  it.prop(
    "moving the selection stays on a listed node and moves at most one place",
    {
      graph: Definition,
      at: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 20 })),
      by: Schema.Literals([-1, 1])
    },
    ({ graph, at, by }) => {
      const list = listed(graph)
      const from = list[at % Math.max(list.length, 1)]?.name ?? null
      const to = moved(list, from, by)

      if (list.length === 0) return assert.isNull(to)

      const distance = Math.abs(list.findIndex((one) => one.name === to) - list.findIndex((one) => one.name === from))
      assert.isAtMost(distance, 1)
    }
  )

  it.prop(
    "saving a node's own fields unchanged gives back the same node",
    { name: NodeName, node: Node },
    ({ name, node }) => {
      if (fieldsOf(node).some((one) => one.value !== one.value.trim())) return
      const fields = Object.fromEntries(fieldsOf(node).map((one) => [one.key, one.value]))

      assert.deepStrictEqual(Result.getOrThrow(change(name, node, fields)), { _tag: "ChangeNode", name, node })
    }
  )

  it("renaming a queue keeps its lease", () => {
    const queue = Schema.decodeSync(Node)({ _tag: "Queue", display: "Tickets", lease: "30 minutes" })
    const renamed = Schema.decodeSync(Node)({ _tag: "Queue", display: "Work", lease: "30 minutes" })

    assert.deepStrictEqual(Result.getOrThrow(change(NodeName.make("tickets"), queue, { display: "Work" })), {
      _tag: "ChangeNode",
      name: NodeName.make("tickets"),
      node: renamed
    })
  })

  it("refuses an agent without a role or a name that is not a node name, and builds a valid one", () => {
    assert.isTrue(Result.isFailure(addition({ kind: "Agent", name: "helper", role: "" })))
    assert.isTrue(Result.isFailure(addition({ kind: "Agent", name: "Not A Name", role: "worker" })))
    assert.deepStrictEqual(
      Result.getOrThrow(addition({ kind: "Agent", name: "storm-helper", in: "storm", role: "worker" })),
      {
        _tag: "AddNode",
        name: NodeName.make("storm-helper"),
        node: {
          _tag: "Agent",
          in: NodeName.make("storm"),
          role: Role.make("worker")
        }
      }
    )
  })

  it("connects only with a known way of connecting", () => {
    assert.isTrue(Result.isFailure(connection({ from: "a", to: "b", kind: "shouts" })))
    assert.isTrue(Result.isSuccess(connection({ from: "storm-pm", to: "storm-lead", kind: "talks" })))
  })
})
