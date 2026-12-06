import { Effect } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import type { HttpServerRequest } from "effect/http"

const pathOf = (request: HttpServerRequest.HttpServerRequest): string =>
  new URL(request.url, "http://storm.invalid").pathname

const isAsset = (path: string): boolean => path !== "/" && !path.endsWith("/")

const fileIn = (dist: string, path: string) => Bun.file(`${dist}${path}`)

export const routes = (dist: string) =>
  HttpRouter.add(
    "GET",
    "/*",
    Effect.fn("Client.page")(function* (request: HttpServerRequest.HttpServerRequest) {
      const path = pathOf(request)
      const asset = fileIn(dist, path)
      const found = yield* Effect.promise(() => asset.exists())
      if (found && isAsset(path)) return HttpServerResponse.fromWeb(new Response(asset))

      return HttpServerResponse.fromWeb(
        new Response(fileIn(dist, "/index.html"), { headers: { "content-type": "text/html; charset=utf-8" } })
      )
    })
  )
