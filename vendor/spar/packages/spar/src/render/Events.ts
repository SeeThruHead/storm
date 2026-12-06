import { Context, Effect, Function, Option, Predicate } from "effect"
import { Frame } from "./internal/frame.ts"
import { Stream } from "effect"
import type { Scope } from "effect"
import { modify } from "./internal/action.ts"
import type { Action, Handler, Modified } from "./internal/action.ts"
import { events, listen, on } from "./internal/listen.ts"
import type { Source } from "./internal/listen.ts"
import { ViewScope } from "./internal/viewScope.ts"
import { OnServer } from "./internal/server.ts"
import * as Dom from "./internal/dom.ts"
import { observed } from "./internal/reactive.ts"
import { fromStream, succeed } from "./Reactive.ts"
import type { Reactive } from "./Reactive.ts"

const hasNoPage = (): boolean => Predicate.isUndefined(Reflect.get(globalThis, "document"))

const outsidePage = Effect.map(
  Effect.context(),
  (context) => Context.get(context, OnServer) || hasNoPage(),
)

const inBrowser = <A, R>(
  there: Effect.Effect<A, never, R>,
  otherwise: A,
): Effect.Effect<A, never, R> =>
  Effect.flatMap(outsidePage, (outside) => (outside ? Effect.succeed(otherwise) : there))

const pageIn = (context: Context.Context<never>): Option.Option<Dom.Page> =>
  Option.flatMap(Context.getOption(context, Frame), (frame) =>
    Option.fromNullOr(frame.target.ownerDocument.defaultView),
  )

const onPage = <R>(
  there: (page: Dom.Page) => Effect.Effect<void, never, R>,
): Effect.Effect<void, never, R> =>
  Effect.flatMap(Effect.context(), (context) => {
    if (Context.get(context, OnServer)) return Effect.void

    return Option.match(pageIn(context), { onNone: () => Effect.void, onSome: there })
  })

const streamInBrowser = <A>(there: Stream.Stream<A>): Stream.Stream<A> =>
  Stream.unwrap(Effect.map(outsidePage, (outside) => (outside ? Stream.empty : there)))

export const title = (text: Reactive<string>): Effect.Effect<void, never, Scope.Scope> =>
  inBrowser(
    Effect.andThen(
      Effect.flatMap(text.get, (now) => Effect.sync(() => Dom.setTitle(now))),
      observed(text, Dom.setTitle),
    ),
    undefined,
  )

export const prevent = <Event>(handler: Handler<Event>): Modified<Event> =>
  modify("preventDefault", handler)

export const stop = <Event>(handler: Handler<Event>): Modified<Event> =>
  modify("stopPropagation", handler)

export const cancel = (event: { readonly preventDefault: () => void }): Action =>
  Effect.sync(() => event.preventDefault())

export const onWindow = <Type extends keyof WindowEventMap>(
  type: Type,
  handler: Handler<WindowEventMap[Type]>,
  options: { readonly capture?: boolean } = {},
): Effect.Effect<void, never, Scope.Scope | ViewScope> =>
  ViewScope.use(() => onPage((page) => listen(page, type, handler, options.capture === true)))

export const onDocument = <Type extends keyof DocumentEventMap>(
  type: Type,
  handler: Handler<DocumentEventMap[Type]>,
): Effect.Effect<void, never, Scope.Scope | ViewScope> =>
  ViewScope.use(() => onPage((page) => listen(page.document, type, handler)))

export const fromWindow = <Type extends keyof WindowEventMap>(
  type: Type,
): Stream.Stream<WindowEventMap[Type]> =>
  streamInBrowser(
    events(
      {
        add: (listener: (event: WindowEventMap[Type]) => void) =>
          window.addEventListener(type, listener),
        remove: (listener) => window.removeEventListener(type, listener),
      },
      Function.identity,
    ),
  )

export const fromDocument = <Type extends keyof DocumentEventMap>(
  type: Type,
): Stream.Stream<DocumentEventMap[Type]> =>
  streamInBrowser(
    events(
      {
        add: (listener: (event: DocumentEventMap[Type]) => void) =>
          document.addEventListener(type, listener),
        remove: (listener) => document.removeEventListener(type, listener),
      },
      Function.identity,
    ),
  )

export const mediaQuery = (query: string): Effect.Effect<Reactive<boolean>, never, Scope.Scope> =>
  inBrowser(
    Effect.suspend(() => {
      const list = window.matchMedia(query)

      return fromStream(
        list.matches,
        events(on(list, "change"), () => list.matches),
      )
    }),
    succeed(false),
  )

const connection: Source<Event> = {
  add: (listener) => ["online", "offline"].forEach((type) => on(window, type).add(listener)),
  remove: (listener) => ["online", "offline"].forEach((type) => on(window, type).remove(listener)),
}

export const online: Effect.Effect<Reactive<boolean>, never, Scope.Scope> = inBrowser(
  Effect.suspend(() =>
    fromStream(
      navigator.onLine,
      events(connection, (event) => event.type === "online"),
    ),
  ),
  succeed(true),
)

export const visible: Effect.Effect<Reactive<boolean>, never, Scope.Scope> = inBrowser(
  Effect.suspend(() =>
    fromStream(
      document.visibilityState === "visible",
      events(on(document, "visibilitychange"), () => document.visibilityState === "visible"),
    ),
  ),
  succeed(true),
)
