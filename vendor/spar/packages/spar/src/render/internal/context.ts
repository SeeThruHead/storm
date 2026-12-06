import { Context, Effect, Option, Scope, Tracer } from "effect"
import type { Element } from "./element.ts"

const spanOf = (rest: Context.Context<never>): Context.Context<never> =>
  Option.match(Context.getOption(rest, Tracer.ParentSpan), {
    onNone: () => Context.empty(),
    onSome: (span) => Context.make(Tracer.ParentSpan, span),
  })

export const inContext = <R>(
  mount: Effect.Effect<Element, never, R | Scope.Scope>,
  context: Context.Context<R>,
): Effect.Effect<Element, never, Scope.Scope> =>
  Effect.updateContext(mount, (rest: Context.Context<Scope.Scope>) =>
    Context.mergeAll(
      rest,
      context,
      spanOf(rest),
      Context.make(Scope.Scope, Context.get(rest, Scope.Scope)),
    ),
  )
