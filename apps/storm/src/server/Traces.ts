import { Principals, forCallers } from "@storm/framework/Identity.ts"
import { Context, Effect, Layer, MutableRef, Struct, Tracer } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import { SpanBuffer, recordedOf } from "spar/devtools/spans"
import type { Recorded } from "spar/devtools/spans"

export const keep = 2000

export const longest = 200

export const shownAttributes: ReadonlySet<string> = new Set([
  "rpc.system",
  "rpc.service",
  "rpc.method",
  "http.request.method",
  "http.response.status_code",
  "http.route",
  "storm.node",
  "storm.message",
  "storm.flow",
  "storm.fact",
  "storm.kind"
])

export const backendPath = "/@spar/backend/0"

const cut = (text: string): string => text.slice(0, longest)

export const shown = (span: Tracer.Span): Recorded => {
  const recorded = recordedOf(span)

  return {
    ...recorded,
    name: cut(recorded.name),
    attributes: Object.fromEntries(
      Object.entries(recorded.attributes)
        .filter(([name]) => shownAttributes.has(name))
        .map(([name, value]) => [name, cut(value)])
    )
  }
}

type Kept = {
  readonly finished: MutableRef.MutableRef<ReadonlyArray<Recorded>>
  readonly open: MutableRef.MutableRef<ReadonlyMap<string, Tracer.Span>>
}

const opened = (kept: Kept, span: Tracer.Span) =>
  MutableRef.update(kept.open, (all) => new Map([...all, [span.spanId, span]]))

const ended = (kept: Kept, span: Tracer.Span) => {
  MutableRef.update(kept.open, (all) => new Map([...all].filter(([id]) => id !== span.spanId)))
  MutableRef.update(kept.finished, (all) => [...all, shown(span)].slice(-keep))
}

const everyKept = (kept: Kept): ReadonlyArray<Recorded> => [
  ...MutableRef.get(kept.finished),
  ...[...MutableRef.get(kept.open).values()].map(shown)
]

const recording = (inner: Tracer.Tracer, kept: Kept): Tracer.Tracer =>
  Tracer.make({
    span: (options) => {
      const span = inner.span(options)
      opened(kept, span)

      return {
        ...Struct.pick(span, ["_tag"]),
        name: span.name,
        spanId: span.spanId,
        traceId: span.traceId,
        parent: span.parent,
        annotations: span.annotations,
        get status() {
          return span.status
        },
        get attributes() {
          return span.attributes
        },
        get links() {
          return span.links
        },
        sampled: span.sampled,
        kind: span.kind,
        end: (endTime, exit) => {
          span.end(endTime, exit)
          ended(kept, span)
        },
        attribute: (key, value) => span.attribute(key, value),
        event: (name, startTime, attributes) => span.event(name, startTime, attributes),
        addLinks: (links) => span.addLinks(links)
      }
    },
    ...(inner.context === undefined ? {} : { context: inner.context })
  })

export const layer: Layer.Layer<SpanBuffer> = Layer.effectContext(
  Effect.map(Effect.tracer, (inner) => {
    const kept: Kept = { finished: MutableRef.make<ReadonlyArray<Recorded>>([]), open: MutableRef.make(new Map()) }

    return Context.make(SpanBuffer, {
      ofTrace: (traceId) => everyKept(kept).filter((span) => span.traceId === traceId),
      recent: () => everyKept(kept)
    }).pipe(Context.add(Tracer.Tracer, recording(inner, kept)))
  })
)

const traceSpans = Effect.gen(function* () {
  const params = yield* HttpRouter.params
  const buffer = yield* SpanBuffer

  return yield* HttpServerResponse.json(buffer.ofTrace(String(params["traceId"]))).pipe(Effect.orDie)
})

const recentSpans = SpanBuffer.use((buffer) => HttpServerResponse.json(buffer.recent()).pipe(Effect.orDie))

const spanRoutes = Effect.fnUntraced(function* (router: HttpRouter.HttpRouter) {
  const principals = yield* Principals
  const callers = forCallers(principals)
  yield* router.add("GET", `${backendPath}/spans`, callers(recentSpans))
  yield* router.add("GET", `${backendPath}/spans/:traceId`, callers(traceSpans))
})

export const routes = HttpRouter.use(spanRoutes)
