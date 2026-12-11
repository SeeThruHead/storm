import * as Fake from "@storm/framework/Fake.ts"
import { Actor } from "@storm/kernel/Actor.ts"
import { DocSlug, FactId, NodeName, TicketKey, generateId } from "@storm/kernel/Ids.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { DateTime, Duration, Effect, Layer, Option, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import { Fact, FactSeq, matches, newestFirst } from "./Fact.ts"
import type { FactFilter, FactKind } from "./Fact.ts"
import type { TimelineCursor } from "./Actions.ts"
import { countsOf, latestMarks, markedAs, pageOf, withMark } from "./Paging.ts"
import { Timeline } from "./Timeline.ts"

const pageSize = 500

type Line = readonly [ago: number, slice: string, actor: string, kind: FactKind, text: string, ref: Ref]

const ticket = (key: string) => Ref.cases.TicketRef.make({ key: TicketKey.make(key) })
const doc = (slug: string) => Ref.cases.DocRef.make({ doc: DocSlug.make(slug) })
const room = (slice: string) => Ref.cases.RoomRef.make({ slice: NodeName.make(slice) })

const lines: ReadonlyArray<Line> = [
  [2, "storm", "storm-lead", "pr", "Reviewed PR 212: replay must sort by id", ticket("ST-131")],
  [4, "storm", "storm-worker-3", "room", "Posted: sidebar running on :5173", room("storm")],
  [6, "storm", "storm-worker-2", "pr", "Pushed a fix to PR 213; checks running again", ticket("ST-134")],
  [9, "storm", "storm-lead", "ticket", "Asked Shane on ST-137: 3 or 5 retries?", ticket("ST-137")],
  [14, "storm", "storm-pm", "ticket", "Moved ST-140 to In progress, assigned storm-worker-3", ticket("ST-140")],
  [16, "storm", "storm-pm", "doc", "Edited the primitives PRD: open question added", doc("prd-primitives")],
  [22, "storm", "storm-worker-1", "pr", "Opened PR 212 for ST-131", ticket("ST-131")],
  [25, "storm", "storm-pm", "ticket", "Created ST-141 from the work Mac's request", ticket("ST-141")],
  [31, "storm", "storm-worker-1", "ticket", "Moved ST-131 to In review", ticket("ST-131")],
  [48, "storm", "storm-lead", "ticket", "Assigned ST-134 to storm-worker-2", ticket("ST-134")],
  [70, "storm", "storm-worker-2", "deploy", "PR 207 merged; the storm node on STHDEV redeployed", ticket("ST-130")],
  [120, "storm", "storm-pm", "doc", "Created the slice sidebar PRD", doc("prd-sidebar")],
  [5, "homelab", "homelab-keeper", "ticket", "Created HL-41 and assigned it to Shane", ticket("HL-41")],
  [18, "homelab", "homelab-worker", "pr", "Opened PR 88: pin the arr stack's digests", ticket("HL-42")],
  [65, "homelab", "homelab-keeper", "deploy", "Nightly Gitea snapshot on Unraid", ticket("HL-39")],
  [30, "media", "media-encoder", "ticket", "Akira at 61%", ticket("MED-12")],
  [140, "media", "media-encoder", "deploy", "Ghost in the Shell added to Plex", ticket("MED-11")],
  [3, "research", "research-scout", "room", "Posted: herdr-core keeps a SQLite registry", room("research")],
  [8, "atlas", "wt-checkout-retry", "pr", "PR 4471 ready for review", ticket("AT-311")],
  [20, "atlas", "wt-flaky-e2e", "pr", "PR 4480 shard 3 timed out", ticket("AT-320")],
  [11, "beacon", "beacon-worker", "pr", "Updated PR 1042: currency next to the amount", ticket("BC-77")],
  [40, "beacon", "beacon-pm", "room", "Answered Priya on the currency column", room("beacon")],
  [300, "beacon", "beacon-lead", "deploy", "PR 1021 deployed to production behind a flag", ticket("BC-74")]
]

export const scripted: ReadonlyArray<readonly [at: Duration.Duration, line: Line]> = [
  [Duration.seconds(20), [0, "storm", "storm-worker-3", "pr", "Opened PR 214 for ST-140", ticket("ST-140")]],
  [Duration.seconds(30), [0, "storm", "storm-worker-2", "deploy", "PR 213 merged; ST-134 is done", ticket("ST-134")]]
]

const factOf = Effect.fnUntraced(function* ([ago, slice, actor, kind, text, ref]: Line) {
  const id = yield* generateId(FactId)
  const now = yield* DateTime.now

  return yield* Schema.decodeEffect(Fact)({
    id,
    at: DateTime.subtract(now, { minutes: ago }),
    slice,
    actor: Actor.cases.Node.make({ node: NodeName.make(actor) }),
    kind,
    text,
    ref
  }).pipe(Effect.orDie)
})

const numbered =
  (index: number) =>
  (fact: Fact): Fact => ({ ...fact, seq: FactSeq.make(index + 1) })

export const layer = Layer.effect(
  Timeline,
  Effect.gen(function* () {
    const first = yield* Effect.forEach(lines, (line, index) => Effect.map(factOf(line), numbered(index)))
    const facts = yield* SubscriptionRef.make<ReadonlyArray<Fact>>(first)
    const random = yield* SecureRandom.SecureRandom

    const record = (line: Line) =>
      Effect.flatMap(Effect.provideService(factOf(line), SecureRandom.SecureRandom, random), (fact) =>
        SubscriptionRef.update(facts, (all) => [...all, numbered(all.length)(fact)])
      )

    yield* Fake.play(scripted.map(([at, line]) => Fake.step(at, record(line))))

    return Timeline.of({
      facts: Effect.fn("Timeline.facts")(function* (filter: FactFilter) {
        const all = yield* SubscriptionRef.get(facts)

        return newestFirst(all.filter(matches(filter)))
      }),
      page: Effect.fn("Timeline.page")(function* (filter: FactFilter, before: Option.Option<TimelineCursor>) {
        const all = yield* SubscriptionRef.get(facts)
        const marks = latestMarks(newestFirst(all).toReversed())
        const shown = newestFirst(all.filter(matches(filter)).filter(markedAs(filter, marks))).map(withMark(marks))
        const page = pageOf(shown, before, pageSize)

        return Option.isNone(before) ? { ...page, counts: countsOf(all), countedTo: FactSeq.make(all.length) } : page
      }),
      factsFromNow: (filter) =>
        Stream.unwrap(
          Effect.map(SubscriptionRef.get(facts), (now) =>
            SubscriptionRef.changes(facts).pipe(Fake.appended, Stream.drop(now.length), Stream.filter(matches(filter)))
          )
        ),
      factsLive: (filter) =>
        SubscriptionRef.changes(facts).pipe(
          Stream.map((all) => newestFirst(all).toReversed()),
          Fake.appended,
          Stream.filter(matches(filter))
        ),
      factsAfter: (filter, after) =>
        SubscriptionRef.changes(facts).pipe(
          Stream.map((all) => newestFirst(all).toReversed()),
          Fake.appended,
          Stream.filter((fact) => (fact.seq ?? 0) > after),
          Stream.filter(matches(filter))
        )
    })
  })
)
