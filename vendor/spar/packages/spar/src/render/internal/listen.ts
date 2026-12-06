import { Context, Effect, Fiber, Option, Predicate, Queue, Stream, Tracer } from "effect"
import type { Scope } from "effect"
import { run, toAction } from "./action.ts"
import type { Action } from "./action.ts"
import { ActionScope } from "./actionScope.ts"
import { report } from "./crash.ts"
import * as Dom from "./dom.ts"
import { viewAt } from "./inspect.ts"

export type Source<E> = {
  readonly add: (listener: (event: E) => void) => void
  readonly remove: (listener: (event: E) => void) => void
}

export const on = (target: EventTarget, type: string): Source<Event> => ({
  add: (listener) => target.addEventListener(type, listener),
  remove: (listener) => target.removeEventListener(type, listener),
})

export const events = <E, A>(source: Source<E>, take: (event: E) => A): Stream.Stream<A> =>
  Stream.callback<A>((queue) => {
    const listener = (event: E): void => {
      Queue.offerUnsafe(queue, take(event))
    }

    return Effect.acquireRelease(
      Effect.sync(() => source.add(listener)),
      () => Effect.sync(() => source.remove(listener)),
    )
  })

const causing = (): Option.Option<Tracer.AnySpan> =>
  Option.flatMap(Option.fromUndefinedOr(Fiber.getCurrent()), (fiber) =>
    Context.getOption(fiber.context, Tracer.ParentSpan),
  )

const causedBy = (effect: Effect.Effect<void>, cause: Option.Option<Tracer.AnySpan>) =>
  Option.match(cause, {
    onNone: () => effect,
    onSome: (span) => Effect.withParentSpan(effect, span, { captureStackTrace: false }),
  })

const rootOf = (span: Tracer.AnySpan): Tracer.AnySpan =>
  span._tag === "Span" && Option.isSome(span.parent) ? rootOf(span.parent.value) : span

const eventOf = (span: Tracer.AnySpan): Option.Option<number> => {
  if (span._tag !== "Span") return Option.none()

  return Option.liftPredicate(span.attributes.get("spar.event"), Predicate.isNumber)
}

export const causedAt = (): Option.Option<number> =>
  Option.flatMap(causing(), (span) => eventOf(rootOf(span)))

export const starterIn = Effect.fnUntraced(function* (scope: Scope.Scope) {
  const services = yield* Effect.context()
  const start = Effect.runForkWith(services)

  return (action: Action): void => {
    start(
      Effect.forkIn(Effect.catchDefect(causedBy(run(action), causing()), report), scope, {
        startImmediately: true,
      }),
    )
  }
})

export const starter = Effect.fnUntraced(function* () {
  const outliving = yield* ActionScope

  return yield* starterIn(outliving)
})

const isIdle = (action: unknown): boolean =>
  Predicate.isNullish(action) || (Array.isArray(action) && action.length === 0)

export const traced = (
  type: string,
  action: unknown,
  target: unknown,
  drawnBy?: string,
): Action => {
  if (isIdle(action)) return []

  return Effect.withSpan(run(action), `on ${type}`, {
    captureStackTrace: false,
    root: true,
    attributes: {
      "spar.kind": "action",
      "spar.event": Dom.nextEvent(),
      ...Option.match(
        Option.orElse(viewAt(target), () => Option.fromUndefinedOr(drawnBy)),
        {
          onNone: () => ({}),
          onSome: (view) => ({ "spar.view": view }),
        },
      ),
    },
  })
}

export const listen = Effect.fnUntraced(function* (
  target: EventTarget,
  type: string,
  handler: unknown,
  capture = false,
) {
  const start = yield* starter()
  const listener = (event: Event): void =>
    start(traced(type, toAction(handler, event), event.currentTarget))

  yield* Effect.acquireRelease(
    Effect.sync(() => target.addEventListener(type, listener, capture)),
    () => Effect.sync(() => target.removeEventListener(type, listener, capture)),
  )
})
