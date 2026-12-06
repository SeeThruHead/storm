import { Context, Duration, Effect, Layer, Option, PubSub, Schedule, Schema, Scope, Stream } from "effect"
import { start } from "./Fact.ts"
import type { NewFact, ReaderName, Seq, StoredFact } from "./Fact.ts"
import { FactLogRepo } from "./FactLogRepo.ts"
import type { FactStoreError } from "./FactLogRepo.ts"
import { replay } from "./Projection.ts"
import type { Projection, ProjectionName } from "./Projection.ts"

export class FactLogUnavailable extends Schema.TaggedError<FactLogUnavailable, { readonly brand: unique symbol }>()(
  "FactLogUnavailable",
  { message: Schema.String }
) {}

type Repo = typeof FactLogRepo.Service

export type Registered = {
  readonly name: ProjectionName
  readonly catchUp: (repo: Repo) => Effect.Effect<void, FactStoreError | Schema.SchemaError>
}

export const pageSize = 500

const nextPage = (page: ReadonlyArray<StoredFact>, size: number): Option.Option<Seq> =>
  page.length < size ? Option.none() : Option.fromNullishOr(page.at(-1)?.seq)

const pagesOf = (repo: Repo, from: Seq, size: number): Stream.Stream<ReadonlyArray<StoredFact>, FactStoreError> =>
  Stream.paginate(from, (seq: Seq) =>
    Effect.map(repo.after(seq, size), (page) => [page.length === 0 ? [] : [page], nextPage(page, size)] as const)
  )

const catchUp = Effect.fnUntraced(function* <S>(repo: Repo, projection: Projection<S>) {
  const saved = yield* repo.saved(projection.name)
  const from = Option.match(saved, { onNone: () => start, onSome: ({ seq }) => seq })
  const state = yield* Option.match(saved, {
    onNone: () => Effect.succeed(projection.initial),
    onSome: ({ state: json }) => Schema.decodeEffect(projection.state)(json)
  })

  return yield* pagesOf(repo, from, pageSize).pipe(
    Stream.runFoldEffect(
      () => state,
      (before, page) => savedAfter(repo, projection, replay({ ...projection, initial: before }, page), page)
    )
  )
})

const savedAfter = Effect.fnUntraced(function* <S>(
  repo: Repo,
  projection: Projection<S>,
  next: S,
  page: ReadonlyArray<StoredFact>
) {
  const last = page.at(-1)
  if (last === undefined) return next
  const json = yield* Schema.encodeEffect(projection.state)(next)
  yield* repo.save(projection.name, { seq: last.seq, state: json })

  return next
})

export const register = <S>(projection: Projection<S>): Registered => ({
  name: projection.name,
  catchUp: (repo) => Effect.asVoid(catchUp(repo, projection))
})

const unavailable = (error: { readonly message: string }) => new FactLogUnavailable({ message: error.message })

export class FactLog extends Context.Service<
  FactLog,
  {
    readonly append: (facts: ReadonlyArray<NewFact>) => Effect.Effect<ReadonlyArray<StoredFact>, FactLogUnavailable>
    readonly after: (seq: Seq, limit: number) => Effect.Effect<ReadonlyArray<StoredFact>, FactLogUnavailable>
    readonly before: (seq: Seq, limit: number) => Effect.Effect<ReadonlyArray<StoredFact>, FactLogUnavailable>
    readonly at: (seqs: ReadonlyArray<Seq>) => Effect.Effect<ReadonlyArray<StoredFact>, FactLogUnavailable>
    readonly pages: (from: Seq, size: number) => Stream.Stream<ReadonlyArray<StoredFact>, FactLogUnavailable>
    readonly facts: (from: Seq) => Stream.Stream<StoredFact, FactLogUnavailable>
    readonly appended: Stream.Stream<StoredFact>
    readonly watch: Effect.Effect<Stream.Stream<StoredFact>, never, Scope.Scope>
    readonly cursor: (reader: ReaderName) => Effect.Effect<Seq, FactLogUnavailable>
    readonly advance: (reader: ReaderName, seq: Seq) => Effect.Effect<void, FactLogUnavailable>
    readonly state: <S>(projection: Projection<S>) => Effect.Effect<S, FactLogUnavailable>
  }
>()("@storm/primitives/FactLog") {
  static readonly layer = (projections: ReadonlyArray<Registered>) =>
    Layer.effect(
      FactLog,
      Effect.gen(function* () {
        const repo = yield* FactLogRepo
        const published = yield* PubSub.unbounded<StoredFact>()

        const append = Effect.fn("FactLog.append")(function* (facts: ReadonlyArray<NewFact>) {
          const inserted = yield* repo.transaction(
            Effect.tap(repo.insert(facts), () => Effect.forEach(projections, (projection) => projection.catchUp(repo)))
          )
          yield* PubSub.publishAll(published, inserted)

          return inserted
        }, Effect.mapError(unavailable))

        const after = Effect.fn("FactLog.after")(function* (seq: Seq, limit: number) {
          return yield* repo.after(seq, limit)
        }, Effect.mapError(unavailable))

        const before = Effect.fn("FactLog.before")(function* (seq: Seq, limit: number) {
          return yield* repo.before(seq, limit)
        }, Effect.mapError(unavailable))

        const at = Effect.fn("FactLog.at")(function* (seqs: ReadonlyArray<Seq>) {
          return yield* repo.at(seqs)
        }, Effect.mapError(unavailable))

        const cursor = Effect.fn("FactLog.cursor")(function* (reader: ReaderName) {
          const seq = yield* repo.cursor(reader)

          return Option.getOrElse(seq, () => start)
        }, Effect.mapError(unavailable))

        const advance = Effect.fn("FactLog.advance")(function* (reader: ReaderName, seq: Seq) {
          yield* repo.advance(reader, seq)
        }, Effect.mapError(unavailable))

        const state = <S>(projection: Projection<S>) =>
          catchUp(repo, projection).pipe(Effect.mapError(unavailable), Effect.withSpan("FactLog.state"))

        return FactLog.of({
          append,
          after,
          before,
          at,
          pages: (from, size) => pagesOf(repo, from, size).pipe(Stream.mapError(unavailable)),
          facts: (from) => pagesOf(repo, from, pageSize).pipe(Stream.flattenIterable, Stream.mapError(unavailable)),
          appended: Stream.fromPubSub(published),
          watch: Effect.map(PubSub.subscribe(published), Stream.fromSubscription),
          cursor,
          advance,
          state
        })
      })
    )
}

export class FactUnrecorded extends Schema.TaggedError<FactUnrecorded, { readonly brand: unique symbol }>()(
  "FactUnrecorded",
  { kinds: Schema.Array(Schema.String), message: Schema.String }
) {}

export type WriteRetry = { readonly times: number; readonly first: Duration.Input }

export const FirstWriteRetry = Context.Reference<WriteRetry>("@storm/primitives/FactLog/FirstWriteRetry", {
  defaultValue: () => ({ times: 6, first: "50 millis" })
})

export const appendSurely = (log: FactLog["Service"], facts: ReadonlyArray<NewFact>) =>
  Effect.flatMap(FirstWriteRetry, ({ times, first }) =>
    log.append(facts).pipe(Effect.retry({ times, schedule: Schedule.exponential(first) }))
  ).pipe(
    Effect.mapError(
      (error) =>
        new FactUnrecorded({
          kinds: [...new Set(facts.map((fact) => fact.kind))],
          message: `The fact log could not record this, so it was not done: ${error.message}`
        })
    ),
    Effect.withSpan("FactLog.appendSurely")
  )
