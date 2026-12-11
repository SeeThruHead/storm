import { Principals, callerOf } from "@storm/framework/Identity.ts"
import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import type { HttpServerRequest } from "effect/http"

export const unknownBrowser =
  "Storm doesn't know this browser yet. On STHDEV, run: bun run --cwd apps/storm login (add --print for another device)."

const pathOf = (request: HttpServerRequest.HttpServerRequest): string =>
  new URL(request.url, "http://storm.invalid").pathname

const isAsset = (path: string): boolean => path !== "/" && !path.endsWith("/")

const fileIn = (dist: string, path: string) => Bun.file(`${dist}${path}`)

const refused = HttpServerResponse.text(unknownBrowser, { status: 401, headers: { "cache-control": "no-store" } })

const page = (dist: string, principals: Principals["Service"]) =>
  Effect.fn("Client.page")(function* (request: HttpServerRequest.HttpServerRequest) {
    const path = pathOf(request)
    const asset = fileIn(dist, path)
    const found = yield* Effect.promise(() => asset.exists())

    if (found && isAsset(path)) return HttpServerResponse.fromWeb(new Response(asset))
    const known = yield* callerOf(request.headers).pipe(Effect.provideService(Principals, principals), Effect.isSuccess)

    if (!known) return refused

    return HttpServerResponse.fromWeb(
      new Response(fileIn(dist, "/index.html"), { headers: { "content-type": "text/html; charset=utf-8" } })
    )
  })

export const routes = (dist: string) =>
  HttpRouter.use((router) =>
    Effect.flatMap(Effect.service(Principals), (principals) => router.add("GET", "/*", page(dist, principals)))
  )
