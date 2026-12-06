import { Context, Effect, Fiber, Option } from "effect"
import * as Diagnostics from "./said.ts"
import * as Cell from "./cell.ts"
import { RowKey, ViewScope } from "./viewScope.ts"

const current = Cell.make<Option.Option<Context.Context<never>>>(Option.none())

export const drawingIn = <A>(context: Context.Context<never>, draw: () => A): Effect.Effect<A> =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const before = current.read()

      current.write(Option.some(context))

      return before
    }),
    () => Effect.sync(draw),
    (before) => Effect.sync(() => current.write(before)),
  )

export const drawingNow = <A>(context: Context.Context<never>, draw: () => A): A => {
  const before = current.read()

  current.write(Option.some(context))

  try {
    return draw()
  } finally {
    current.write(before)
  }
}

const viewName = (label: string): string => label.replace(/(#\d+|\[.*\])$/, "")

const outside = () => new Error(Diagnostics.text("SPAR_COMPONENT_OUTSIDE_A_VIEW"))

const isInComponent = (context: Context.Context<never>): boolean =>
  Option.isSome(Context.getOption(context, ViewScope))

const runningHere = (): Option.Option<Context.Context<never>> =>
  Option.fromUndefinedOr(Fiber.getCurrent()).pipe(
    Option.map((fiber) => fiber.context),
    Option.filter(isInComponent),
  )

export const drawingView = (): string | undefined =>
  Option.getOrUndefined(
    Option.map(
      Option.flatMap(Option.orElse(current.read(), runningHere), (context) =>
        Context.getOption(context, ViewScope),
      ),
      (mounted) => viewName(mounted.label),
    ),
  )

export const drawnHere = (): (<A>(draw: () => A, row?: string) => A) => {
  const context = Option.orElse(current.read(), runningHere)

  return (draw, row) =>
    Option.match(context, {
      onNone: draw,
      onSome: (here) => drawingNow(row === undefined ? here : Context.add(here, RowKey, row), draw),
    })
}

export const writtenHere = (): Context.Context<never> =>
  Option.getOrThrowWith(Option.orElse(current.read(), runningHere), outside)
