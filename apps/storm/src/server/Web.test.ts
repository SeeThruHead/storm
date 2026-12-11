import { assert, describe, it } from "@effect/vitest"
import { Effect, Layer, Ref } from "effect"
import { HttpRouter } from "effect/http"
import * as Server from "@storm/framework/Server.ts"
import * as Fakes from "./Fakes.ts"
import * as Traces from "./Traces.ts"
import * as Web from "./Web.ts"

const recording = (seen: Ref.Ref<ReadonlyArray<Web.Route>>) =>
  Layer.effect(
    HttpRouter.HttpRouter,
    Effect.map(HttpRouter.make, (router) =>
      HttpRouter.HttpRouter.of({
        ...router,
        add: (method, path, handler, options) =>
          Effect.andThen(
            Ref.update(seen, (all) => [...all, { method, path }]),
            router.add(method, path, handler, options)
          ),
        addAll: (routes) =>
          Effect.andThen(
            Ref.update(seen, (all) => [...all, ...routes.map((route) => ({ method: route.method, path: route.path }))]),
            router.addAll(routes)
          )
      })
    )
  )

const sameRoute = (left: Web.Route, right: Web.Route): boolean =>
  left.method === right.method && left.path === right.path

const rpc: ReadonlyArray<string> = [Server.path, Server.socketPath]

const concrete = (path: string): string => path.replaceAll(/\*|:[A-Za-z]+/g, "x")

const isOpen = (route: Web.Route): boolean => Web.open.some((known) => sameRoute(known, route))

describe("the server's routes", () => {
  it.live("every route needs a credential except the page, its assets and the login link", () =>
    Effect.gen(function* () {
      const seen = yield* Ref.make<ReadonlyArray<Web.Route>>([])
      yield* Layer.build(
        Web.routes("/nowhere").pipe(
          Layer.provide(Fakes.layer),
          HttpRouter.provideRequest(Traces.layer),
          Layer.provideMerge(recording(seen))
        )
      )
      const routes = yield* Ref.get(seen)
      const guardedElsewhere = routes.filter((route) => !isOpen(route) && !rpc.includes(route.path))

      const web = HttpRouter.toWebHandler(
        Web.routes("/nowhere").pipe(Layer.provide(Fakes.layer), HttpRouter.provideRequest(Traces.layer)),
        {
          disableLogger: true
        }
      )

      const answers = yield* Effect.forEach(guardedElsewhere, (route) =>
        Effect.promise(() =>
          web.handler(new Request(`http://storm.test${concrete(route.path)}`, { method: route.method }))
        ).pipe(Effect.map((response) => ({ ...route, status: response.status })))
      )

      yield* Effect.promise(() => web.dispose())

      assert.includeDeepMembers(
        routes.map((route) => route.path),
        [...rpc, ...Web.open.map((route) => route.path)]
      )
      assert.deepStrictEqual(
        answers.filter((answer) => answer.status !== 401 && answer.status !== 403),
        []
      )
    }).pipe(Effect.scoped)
  )
})
