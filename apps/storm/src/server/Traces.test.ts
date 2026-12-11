import { describe, expect, it } from "@effect/vitest"
import { Deferred, Effect, Fiber } from "effect"
import { SpanBuffer, textOf } from "spar/devtools/spans"
import { keep, layer, longest } from "./Traces.ts"

const secret = "hunter2-the-stored-secret"

const token = "storm-token-0190d000-7000-8000"

const spanned = (name: string, attributes: Record<string, unknown>) =>
  Effect.void.pipe(Effect.withSpan(name, { attributes }))

describe("Traces", () => {
  it.effect("keeps a span's name, timing and route, and no payload, header, cookie or query", () =>
    Effect.gen(function* () {
      yield* spanned("RpcServer.StoreSecret", {
        "rpc.method": "StoreSecret",
        "rpc.system": "effect-rpc",
        "http.route": "/rpc/ws",
        payload: { value: secret },
        value: secret,
        "http.request.header.cookie": `storm_token=${token}`,
        "http.request.header.authorization": `Bearer ${token}`,
        "url.query": `token=${token}`,
        "url.full": `http://127.0.0.1/rpc/ws?token=${token}`
      })
      const buffer = yield* SpanBuffer
      const [span] = buffer.recent()

      expect(span?.name).toBe("RpcServer.StoreSecret")
      expect(span?.endedAt).not.toBeNull()
      expect(span?.attributes).toStrictEqual({
        "rpc.method": "StoreSecret",
        "rpc.system": "effect-rpc",
        "http.route": "/rpc/ws"
      })
      expect(textOf(buffer.recent())).not.toContain(secret)
      expect(textOf(buffer.recent())).not.toContain(token)
    }).pipe(Effect.provide(layer))
  )

  it.effect("bounds every span's size and keeps only the newest spans", () =>
    Effect.gen(function* () {
      const huge = "x".repeat(longest * 50)
      yield* Effect.forEach(
        Array.from({ length: keep + 5 }, (_, index) => index),
        (index) => spanned(`${index} ${huge}`, { "rpc.method": huge })
      )
      const buffer = yield* SpanBuffer
      const recent = buffer.recent()

      expect(recent).toHaveLength(keep)
      expect(recent[0]?.name.startsWith("5 ")).toBe(true)
      expect(recent.every((span) => span.name.length <= longest)).toBe(true)
      expect(recent.every((span) => (span.attributes["rpc.method"] ?? "").length <= longest)).toBe(true)
    }).pipe(Effect.provide(layer))
  )

  it.effect("shows a span still running, with the node and message it is about, once and finished after it ends", () =>
    Effect.gen(function* () {
      const finish = yield* Deferred.make<void>()

      const running = yield* Deferred.await(finish).pipe(
        Effect.withSpan("AgentKind.turn", { attributes: { "storm.node": "storm-pm", "storm.message": "m-1" } }),
        Effect.forkChild({ startImmediately: true })
      )

      const buffer = yield* SpanBuffer
      const whileRunning = buffer.recent().filter((span) => span.name === "AgentKind.turn")
      yield* Deferred.succeed(finish, undefined)
      yield* Fiber.join(running)
      const afterwards = buffer.recent().filter((span) => span.name === "AgentKind.turn")

      expect(whileRunning.map((span) => [span.endedAt, span.attributes])).toStrictEqual([
        [null, { "storm.node": "storm-pm", "storm.message": "m-1" }]
      ])
      expect(afterwards).toHaveLength(1)
      expect(afterwards[0]?.endedAt).not.toBeNull()
    }).pipe(Effect.provide(layer))
  )

  it.effect("finds the spans of one trace, child spans included", () =>
    Effect.gen(function* () {
      const traceId = yield* Effect.void.pipe(
        Effect.withSpan("inner"),
        Effect.andThen(Effect.currentSpan),
        Effect.map((span) => span.traceId),
        Effect.withSpan("outer")
      )

      yield* spanned("elsewhere", {})
      const buffer = yield* SpanBuffer

      expect(buffer.ofTrace(traceId).map((span) => span.name)).toStrictEqual(["inner", "outer"])
    }).pipe(Effect.provide(layer))
  )
})
