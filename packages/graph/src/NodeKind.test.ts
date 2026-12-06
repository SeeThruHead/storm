import { describe, expectTypeOf, it } from "vitest"
import type { Actor } from "@storm/kernel/Actor.ts"
import type { NodeContext, Outlet } from "./NodeKind.ts"

describe("NodeKind types", () => {
  it("give a node kind no way to name a node it is not wired to", () => {
    expectTypeOf<NodeContext>().not.toHaveProperty("send")
    expectTypeOf<keyof NodeContext>().toEqualTypeOf<
      "name" | "node" | "outlets" | "outletChanges" | "record" | "progressed"
    >()
    expectTypeOf<Parameters<Outlet["send"]>>().toEqualTypeOf<[text: string, sender?: Actor | undefined]>()
  })
})
