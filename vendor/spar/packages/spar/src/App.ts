import { Cause, Effect, Layer, Option, Scheduler, Schema, Semaphore, Tracer } from "effect"
import type { Context } from "effect"
import * as Cell from "./render/build/cell.ts"
import { Text, stateId } from "./internal/dehydrated.ts"
import type { Dehydrated } from "./internal/dehydrated.ts"
import { clearedAfter, drawnOn, pageIn, runOn } from "./render/host/page.ts"
import { Seed } from "./internal/seed.ts"
import { OnServer } from "./render/build/server.ts"
import { Tree, UiTree } from "./internal/uiTree.ts"
import { OnBrowserScheduler, browserScheduler } from "./render/host/scheduler.ts"
import * as Dom from "./render/host/dom.ts"
import { Frame, noPage } from "./render/host/frame.ts"
import { toHtml } from "./render/host/html.ts"
import { Preload } from "./internal/preload.ts"
import { installed } from "./internal/hook.ts"
import { starter } from "./render/host/listen.ts"
import * as Pieces from "./internal/pieces.ts"
import { fromCell } from "./render/build/reactive.ts"
import { live } from "./render/host/rendererIn.ts"
import * as Renderer from "./render/Renderer.ts"
import { Inspector } from "./Store.ts"
import type { Router } from "./Router.ts"
import type { Mountable } from "./render/View.ts"
import { child, rooted } from "./render/build/component.ts"
import type { AtRoot } from "./render/build/component.ts"

export { CrashReporter } from "./render/host/crash.ts"
export type { Where as CrashWhere } from "./render/host/crash.ts"
export type { Frame } from "./render/host/frame.ts"

export type NoProps = Readonly<Record<string, never>>

type Drawn<R, LayerError> = {
  readonly target: HTMLElement
  readonly layer: Layer.Layer<NoInfer<AtRoot<R>>, LayerError>
}

type Rendered<R, LayerError> = {
  readonly target?: undefined
  readonly layer: Layer.Layer<NoInfer<AtRoot<R>> | Renderer.Renderer, LayerError>
}

type Options<R, LayerError> = (Drawn<R, LayerError> | Rendered<R, LayerError>) & {
  readonly shown?: Effect.Effect<void>
}

const provided = <R, LayerError, Rest>(
  app: Effect.Effect<never, LayerError, Exclude<R, Frame> | Renderer.Renderer | Rest>,
  options: Options<R, LayerError>,
): Effect.Effect<never, LayerError, Rest> =>
  options.target === undefined
    ? Effect.provide(app, rooted<R, Renderer.Renderer, LayerError>(options.layer))
    : Effect.provide(
        app,
        Layer.merge(rooted<R, never, LayerError>(options.layer), Renderer.dom(options.target)),
      )

const sent = (): Option.Option<Dehydrated> =>
  Option.flatMap(Option.fromNullOr(Dom.textOf(stateId)), Schema.decodeUnknownOption(Text))

const nothingSent: Dehydrated = { stores: {}, ui: [], trace: null }

const continued = (state: Dehydrated) =>
  Option.match(Option.fromNullOr(state.trace), {
    onNone: () => ({}),
    onSome: (trace) => ({ parent: Tracer.externalSpan({ ...trace, sampled: true }) }),
  })

const rehearsal =
  <R>(component: Mountable<NoProps, never, R>, context: Context.Context<Exclude<R, Frame>>) =>
  (memory: Layer.Layer<Router>): Effect.Effect<void> =>
    Effect.flatMap(Layer.build(memory), (router) =>
      Effect.flatMap(child(component, {}), toHtml).pipe(
        Effect.provide(router),
        Effect.provideService(Frame, noPage),
        Effect.provideService(OnServer, true),
        Effect.provideService(UiTree, new Tree()),
        Effect.provideService(Inspector, Inspector.defaultValue()),
      ),
    ).pipe(Effect.provide(context), Effect.scoped, Effect.asVoid)

type Taking = {
  readonly adopters: Cell.Cell<ReadonlyMap<string, Pieces.Adopt>>
  readonly expecting: Cell.Cell<boolean>
}

const adopted = (taking: Taking, piece: unknown) =>
  Effect.forEach(
    Option.toArray(Schema.decodeUnknownOption(Pieces.Piece)(piece)),
    (taken) =>
      Effect.andThen(
        Effect.forEach(
          Object.entries(taken.stores),
          ([key, held]) => taking.adopters.read().get(key)?.(held) ?? Effect.void,
          { discard: true },
        ),
        Effect.sync(() => taking.expecting.write(taking.expecting.read() && taken.done !== true)),
      ),
    { discard: true },
  )

const taken = Effect.fnUntraced(function* (taking: Taking) {
  const start = yield* starter()
  const turn = yield* Semaphore.make(1)

  Dom.takePieces(Pieces.holder, (piece) =>
    start(Semaphore.withPermit(turn, adopted(taking, piece))),
  )
  Dom.whenParsed(() =>
    start(
      Semaphore.withPermit(
        turn,
        Effect.sync(() => taking.expecting.write(false)),
      ),
    ),
  )
})

const inPageOnly = (renderer: Renderer.Live, effect: Effect.Effect<void>) =>
  renderer.inPage ? effect : Effect.void

const scheduled = <A, E, R>(running: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.flatMap(OnBrowserScheduler, (inBrowser) =>
    inBrowser ? Effect.provideService(running, Scheduler.Scheduler, browserScheduler) : running,
  )

const started = <R, LayerError>(
  component: Mountable<NoProps, never, R>,
  options: Options<R, LayerError>,
  existing: (target: Dom.Host) => Dom.Cursor | undefined,
  state: Dehydrated,
  name: string,
): Effect.Effect<never, LayerError> => {
  const adopters = Cell.make<ReadonlyMap<string, Pieces.Adopt>>(new Map())
  const expecting = Cell.make(state.pieces === true)

  const app = Effect.all({
    scope: Effect.scope,
    renderer: live,
    context: Effect.context<Exclude<R, Frame>>(),
  }).pipe(
    Effect.tap(({ renderer }) =>
      inPageOnly(
        renderer,
        Effect.sync(() => Dom.markTaken(renderer.target, Pieces.taken)),
      ),
    ),
    Effect.flatMap(({ scope, renderer, context }) => {
      const page = pageIn(renderer, scope, existing(renderer.target))

      return Effect.andThen(
        Effect.map(Effect.service(UiTree), (tree) => tree.restore(state.ui)),
        child(component, {}),
      ).pipe(
        drawnOn(page),
        (mounted) =>
          Effect.withSpan(mounted, name, { captureStackTrace: false, ...continued(state) }),
        Effect.andThen(options.shown ?? Effect.void),
        Effect.andThen(inPageOnly(renderer, taken({ adopters, expecting }))),
        Effect.andThen(
          Option.match(installed.read(), {
            onNone: () => Effect.void,
            onSome: (hook) => hook.attach,
          }),
        ),
        Effect.andThen(clearedAfter(page)),
        runOn(page),
        Effect.provideService(Preload, rehearsal(component, context)),
      )
    }),
    Effect.andThen(Effect.never),
  )

  return provided(app, options).pipe(
    Effect.provideService(Pieces.Adopters, {
      register: (key, adopt) =>
        Effect.sync(() => adopters.write(new Map([...adopters.read(), [key, adopt]]))),
    }),
    Effect.provideService(Pieces.Expected, fromCell(expecting)),
    Effect.provideService(
      Seed,
      Pieces.seededWith(state.stores, Pieces.arrivedEarly(Dom.waitingPieces(Pieces.holder))),
    ),
    (running) =>
      Option.match(installed.read(), {
        onNone: () => running,
        onSome: (hook) => hook.wrap(running),
      }),
    Effect.scoped,
    scheduled,
    Effect.tapCauseIf(Cause.hasDies, (cause) => Effect.logError(`${name} stopped`, cause)),
  )
}

export const mount = <R = never, LayerError = never>(
  component: Mountable<NoProps, never, R>,
  options: Options<R, LayerError>,
): Effect.Effect<never, LayerError> =>
  started(component, options, () => undefined, nothingSent, "App.mount")

export const hydrate = <R = never, LayerError = never>(
  component: Mountable<NoProps, never, R>,
  options: Options<R, LayerError>,
): Effect.Effect<never, LayerError> =>
  Effect.suspend(() =>
    started(
      component,
      options,
      Dom.cursorIn,
      Option.getOrElse(sent(), () => nothingSent),
      "App.hydrate",
    ),
  )
