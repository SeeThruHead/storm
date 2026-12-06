import { Context, Effect, Fiber, Option } from "effect"
import { inspecting } from "./inspect.ts"
import type { Fields } from "./props.ts"
import { ViewScope } from "./viewScope.ts"
import type { Mounted } from "./viewScope.ts"

type Known = {
  readonly fields?: Fields
  readonly services?: ReadonlyArray<string>
  readonly built?: unknown
}

const about = new WeakMap<Mounted, Known>()

export const knownOf = (mounted: Mounted): Known => about.get(mounted) ?? {}

const noted = (known: Known) => (context: Context.Context<never>) => {
  if (Option.isNone(inspecting.read())) return

  Option.map(Context.getOption(context, ViewScope), (mounted) =>
    about.set(mounted, { ...knownOf(mounted), ...known }),
  )
}

export const noteHere = (known: Known): void => {
  Option.map(Option.fromUndefinedOr(Fiber.getCurrent()), (fiber) => noted(known)(fiber.context))
}

export const noting =
  (known: Known) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.tap(effect, () => Effect.map(Effect.context(), noted(known)))
