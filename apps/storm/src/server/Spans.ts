import { Context, Exit, Option, Schema, Tracer } from "effect"

export const Recorded = Schema.Struct({
  name: Schema.String,
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: Schema.NullOr(Schema.String),
  startedAt: Schema.Finite,
  endedAt: Schema.NullOr(Schema.Finite),
  failed: Schema.Boolean,
  attributes: Schema.Record(Schema.String, Schema.String)
})

export type Recorded = typeof Recorded.Type

const millis = (nanos: bigint): number => Number(nanos / 1000n) / 1000

const endOf = (status: Tracer.SpanStatus): Pick<Recorded, "endedAt" | "failed"> =>
  "endTime" in status
    ? { endedAt: millis(status.endTime), failed: Exit.isFailure(status.exit) }
    : { endedAt: null, failed: false }

export const recordedOf = (span: Tracer.Span): Recorded => ({
  name: span.name,
  traceId: span.traceId,
  spanId: span.spanId,
  parentSpanId: Option.match(span.parent, { onNone: () => null, onSome: (parent) => parent.spanId }),
  startedAt: millis(span.status.startTime),
  ...endOf(span.status),
  attributes: Object.fromEntries([...span.attributes].map(([name, value]) => [name, String(value)] as const))
})

export class SpanBuffer extends Context.Service<
  SpanBuffer,
  {
    readonly ofTrace: (traceId: string) => ReadonlyArray<Recorded>
    readonly recent: () => ReadonlyArray<Recorded>
  }
>()("storm/server/SpanBuffer") {}

const Listed = Schema.fromJsonString(Schema.Array(Recorded))

export const textOf = (spans: ReadonlyArray<Recorded>): string => Schema.encodeSync(Listed)(spans)

export const fromText = Schema.decodeUnknownSync(Listed)
