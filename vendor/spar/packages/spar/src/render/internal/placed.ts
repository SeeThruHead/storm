import type { Context, Effect, Scope } from "effect"
import { inContext } from "./context.ts"
import { keyed } from "./element.ts"
import type { Element } from "./element.ts"
import { succeed } from "./reactive.ts"

export const placedIn = (
  context: Context.Context<never>,
  name: string,
  mount: Effect.Effect<Element, never, Scope.Scope>,
): Element =>
  keyed({
    kind: "mounted",
    items: succeed([name]),
    key: (only: string) => only,
    mount: () => inContext(mount, context),
  })
