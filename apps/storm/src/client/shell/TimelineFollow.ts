import { taxonomyOf } from "@storm/graph/Taxonomy.ts"
import type { TimelineCursor } from "@storm/timeline/Actions.ts"
import type { FactFilter } from "@storm/timeline/Fact.ts"
import { Effect, Option, Stream } from "effect"
import type { RpcClientError } from "effect/rpc"
import type { Unidentified } from "@storm/framework/Identity.ts"
import { Live } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { reconnecting } from "./Reconnect.ts"
import { StormApi } from "./StormApi.ts"
import { filterKey, nextCursor } from "./TimelineFeed.ts"
import { filterFor } from "./TimelineRows.ts"

const enoughRows = 100

const filterIn = (state: LiveState): FactFilter => filterFor(state.viewer.timeline, taxonomyOf(state.graph))

const olderPage = Effect.fn("TimelineFollow.olderPage")(function* (filter: FactFilter, cursor: TimelineCursor) {
  const live = yield* Live
  const { call } = yield* StormApi
  yield* live.commands.feedLoadingOlder({})

  const page = yield* call("FactsPage", { filter, before: cursor }).pipe(
    Effect.tapCause((cause) => Effect.logWarning("The timeline could not read older events", cause)),
    Effect.tapError(() => live.commands.feedOlderStopped({}))
  )

  yield* live.commands.feedPaged({ filter, page })
})

const olderUntil: (
  enough: number
) => Effect.Effect<void, RpcClientError.RpcClientError | Unidentified, Live | StormApi> = Effect.fnUntraced(function* (
  enough: number
) {
  const live = yield* Live
  const { feed } = yield* live.state.get

  if (feed.rows.length >= enough) return
  const cursor = nextCursor(feed)

  if (Option.isNone(cursor)) return
  yield* olderPage(feed.filter, cursor.value)
  yield* olderUntil(enough)
})

export const olderRows = Effect.fn("TimelineFollow.olderRows")(function* () {
  const live = yield* Live
  const { feed } = yield* live.state.get
  yield* olderUntil(feed.rows.length + enoughRows).pipe(Effect.ignore)
})

const watched = Effect.fnUntraced(function* () {
  const live = yield* Live
  const { call } = yield* StormApi
  const { feed } = yield* live.state.get

  yield* call("WatchFacts", { filter: {}, after: feed.reached }).pipe(
    Stream.runForEach((fact) => live.commands.factArrived(fact))
  )
})

const fed = Effect.fn("TimelineFollow.fed")(function* (filter: FactFilter) {
  const live = yield* Live
  const { call } = yield* StormApi
  yield* live.commands.feedOpened(filter)
  const page = yield* call("FactsPage", { filter })
  yield* live.commands.feedPaged({ filter, page })
  yield* Effect.forkScoped(olderRows())
  yield* watched().pipe(
    Effect.tapCause((cause) => Effect.logWarning("The timeline lost its feed, trying again", cause)),
    Effect.retry(reconnecting)
  )
})

export const followFeed = Effect.fn("TimelineFollow.followFeed")(function* () {
  const live = yield* Live
  const now = yield* live.state.get
  yield* Stream.concat(Stream.make(now), live.state.changes).pipe(
    Stream.map(filterIn),
    Stream.changesWith((before, after) => filterKey(before) === filterKey(after)),
    Stream.switchMap((filter) => Stream.fromEffect(Effect.scoped(fed(filter)))),
    Stream.runDrain,
    Effect.tapCause((cause) => Effect.logWarning("The timeline lost its feed, trying again", cause)),
    Effect.retry(reconnecting),
    Effect.ignore
  )
})
