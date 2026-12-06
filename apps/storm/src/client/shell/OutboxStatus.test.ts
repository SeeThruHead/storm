import { assert, describe, it } from "@effect/vitest"
import { NodeActor } from "@storm/kernel/Actor.ts"
import { owner } from "@storm/kernel/Actor.testing.ts"
import { ActionKey, NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, Schema } from "effect"
import { initialState } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { notConfirmed } from "./Outbox.ts"
import type { ItemState, Pending } from "./Outbox.ts"
import { failedItems, waitingCount, waitingLine } from "./OutboxStatus.tsx"

const agent = NodeActor.make({ node: NodeName.make("storm-pm") })

const key = (n: number) => Schema.decodeSync(ActionKey)(`0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`)

const item = (n: number, state: ItemState, actor: Pending["actor"] = owner): Pending => ({
  key: key(n),
  actor,
  action: { _tag: "SendFromWindow", payload: { window: NodeName.make("storm-window"), text: `message ${n}` } },
  made: DateTime.makeUnsafe(0),
  state
})

const signedInWith = (outbox: ReadonlyArray<Pending>): LiveState => ({ ...initialState, me: owner, outbox })

describe("the outbox status", () => {
  it("counts only what couldn't reach Storm, and lists what was refused or not confirmed with its reason", () => {
    const state = signedInWith([
      item(1, { _tag: "Queued" }),
      item(2, { _tag: "Sending" }),
      item(3, { _tag: "Waiting", retryAt: DateTime.makeUnsafe(0), tries: 2 }),
      item(4, { _tag: "Failed", reason: "This window has no edges yet, so a message would go nowhere." }),
      item(5, { _tag: "Waiting", retryAt: DateTime.makeUnsafe(0), tries: 1 }, agent),
      item(6, { _tag: "Unconfirmed", reason: notConfirmed })
    ])

    assert.strictEqual(waitingCount(state), 1)
    assert.deepStrictEqual(failedItems(state), [
      {
        key: key(4),
        what: "Message from storm-window",
        outcome: "failed",
        reason: "This window has no edges yet, so a message would go nowhere."
      },
      { key: key(6), what: "Message from storm-window", outcome: "was not confirmed", reason: notConfirmed }
    ])
  })

  it("shows nothing until Storm says who is signed in", () => {
    const state = { ...signedInWith([item(1, { _tag: "Failed", reason: "no" })]), me: null }

    assert.strictEqual(waitingCount(state), 0)
    assert.deepStrictEqual(failedItems(state), [])
  })

  it("says how many changes are waiting, and nothing when none are", () => {
    assert.strictEqual(waitingLine(0), null)
    assert.strictEqual(waitingLine(1), "1 change waiting for Storm, trying again")
    assert.strictEqual(waitingLine(3), "3 changes waiting for Storm, trying again")
  })
})
