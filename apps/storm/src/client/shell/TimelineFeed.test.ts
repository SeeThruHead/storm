import { assert, describe, it } from "@effect/vitest"
import { storedCategories } from "@storm/graph/Events.ts"
import { FactId, NodeName } from "@storm/kernel/Ids.ts"
import { TimelineCursor } from "@storm/timeline/Actions.ts"
import type { Page } from "@storm/timeline/Actions.ts"
import * as Counts from "@storm/timeline/Counts.ts"
import { EventKindName, FactKind, FactSeq } from "@storm/timeline/Fact.ts"
import type { Fact, FactFilter } from "@storm/timeline/Fact.ts"
import { countsOf } from "@storm/timeline/Paging.ts"
import { DateTime, Option, Schema } from "effect"
import { arrived, belongs, nextCursor, opened, paged, tallied } from "./TimelineFeed.ts"
import type { Feed } from "./TimelineFeed.ts"
import { filterFor, everything } from "./TimelineRows.ts"

const Actor = Schema.Literals(["storm-pm", "storm-lead", "storm-queue"])
const Slice = Schema.Literals(["storm", "homelab"])
const Category = Schema.Literals(["chat", "plan", "error", "lease"])

const Logged = Schema.Struct({ kind: FactKind, actor: Actor, slice: Slice })

const Small = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(60))

const Seam = Schema.Struct({
  logged: Schema.Array(Logged).check(Schema.isMaxLength(40)),
  pageSize: Small,
  counted: Small,
  overlap: Small,
  kinds: Schema.Array(Category).check(Schema.isMaxLength(2)),
  agent: Schema.NullOr(Actor)
})

type Seam = typeof Seam.Type

const idOf = (seq: number): FactId => FactId.make(`018f0000-0000-7000-8000-${String(seq).padStart(12, "0")}`)

const factOf = (logged: typeof Logged.Type, index: number): Fact => ({
  id: idOf(index + 1),
  seq: FactSeq.make(index + 1),
  at: DateTime.add(DateTime.makeUnsafe("2026-12-06T09:00:00Z"), { minutes: index }),
  slice: NodeName.make(logged.slice),
  actor: { _tag: "Node", node: NodeName.make(logged.actor) },
  kind: logged.kind,
  text: `${logged.kind} ${index}`,
  ref: { _tag: "RoomRef", slice: NodeName.make(logged.slice) }
})

const newestFirst = (facts: ReadonlyArray<Fact>): ReadonlyArray<Fact> => facts.toReversed()

const pageOf = (log: ReadonlyArray<Fact>, filter: FactFilter, before: number, size: number): Page => {
  const read = log.slice(Math.max(0, before - size), before)
  const facts = newestFirst(read.filter(belongs(filter)))

  return before - size > 0 ? { facts, older: TimelineCursor.make(before - size) } : { facts }
}

const firstPage = (log: ReadonlyArray<Fact>, filter: FactFilter, counted: number, size: number): Page => ({
  ...pageOf(log, filter, counted, size),
  counts: countsOf(log.slice(0, counted)),
  countedTo: FactSeq.make(counted)
})

const allPages = (feed: Feed, log: ReadonlyArray<Fact>, size: number, left: number): Feed =>
  Option.match(nextCursor(feed), {
    onNone: () => feed,
    onSome: (cursor) =>
      left === 0
        ? feed
        : allPages(paged(feed, feed.filter, pageOf(log, feed.filter, cursor, size)), log, size, left - 1)
  })

const fed = ({ logged, pageSize, counted, overlap, kinds, agent }: Seam) => {
  const log = logged.map(factOf)
  const size = pageSize + 1
  const cut = counted % (log.length + 1)

  const filter = filterFor(
    { ...everything, kinds: kinds.map((kind) => EventKindName.make(kind)), agent },
    storedCategories
  )

  const first = paged(opened(filter), filter, firstPage(log, filter, cut, size))
  const replayed = log.slice(Math.max(0, cut - overlap))
  const live = replayed.reduce((feed, fact) => arrived(feed, fact, false), first)

  return { log, filter, feed: allPages(live, log, size, log.length + 1) }
}

const totals = (counts: Counts.Counts) => tallied(counts, { group: Option.none(), actors: [], from: Option.none() }, [])

describe("the Timeline feed", () => {
  it.prop(
    "pages read from any cut, with arrivals that overlap the newest page, give the rows and counts of the whole log",
    { seam: Seam },
    ({ seam }) => {
      const { log, filter, feed } = fed(seam)

      assert.deepStrictEqual(
        feed.rows.map((fact) => fact.seq),
        newestFirst(log.filter(belongs(filter))).map((fact) => fact.seq)
      )
      assert.deepStrictEqual(totals(feed.counts), totals(countsOf(log)))
      assert.strictEqual(feed.older._tag, "Start")
    }
  )

  it("ignores a page read for a filter it has since left", () => {
    const now: FactFilter = { countedKinds: ["error"] }
    const left: FactFilter = { countedKinds: ["message"] }
    const feed = paged(opened(now), left, { facts: [], counts: Counts.empty, countedTo: FactSeq.make(3) })

    assert.strictEqual(feed.older._tag, "Unread")
    assert.strictEqual(feed.countedTo, 0)
  })
})
