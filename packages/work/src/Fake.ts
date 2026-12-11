import * as Fake from "@storm/framework/Fake.ts"
import { NodeActor, PersonActor } from "@storm/kernel/Actor.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import {
  BoardId,
  CommentId,
  NodeName,
  PersonHandle,
  SavedViewId,
  TicketId,
  TicketKey,
  generateId
} from "@storm/kernel/Ids.ts"
import { DateTime, Duration, Effect, Layer, Option, Schema, Stream, SubscriptionRef } from "effect"
import type { CommentId as CommentIdType, SavedViewId as SavedViewIdType } from "@storm/kernel/Ids.ts"
import { SecureRandom } from "effect/crypto"
import { Board, BoardNotFound, Filter, Ticket, TicketNotFound, ViewNotFound, applyFilter } from "./Ticket.ts"
import type { Comment, SavedView, Status } from "./Ticket.ts"
import { Work } from "./Work.ts"

type Row = readonly [
  key: string,
  title: string,
  repo: string,
  status: Status,
  assignee: string | null,
  reviewer: string | null,
  pullRequests: ReadonlyArray<number>,
  doc: string | null
]

type Meta = {
  readonly priority?: string
  readonly type?: string
  readonly tags?: ReadonlyArray<string>
  readonly parent?: string
  readonly blockedBy?: ReadonlyArray<string>
  readonly dueInHours?: number
}

type BoardFixture = {
  readonly slice: string
  readonly name: string
  readonly store: string
  readonly sync: { readonly state: string; readonly note: string }
  readonly repos: ReadonlyArray<string>
  readonly rows: ReadonlyArray<Row>
}

const statuses = ["backlog", "todo", "doing", "review", "done"]

const boards: ReadonlyArray<BoardFixture> = [
  {
    slice: "storm",
    name: "Storm board",
    store: "storm",
    sync: { state: "local", note: "Storm's own store, nothing to sync" },
    repos: ["storm", "spar", "sth-mcp"],
    rows: [
      [
        "ST-131",
        "Event log as a plain SQL table",
        "storm",
        "review",
        "storm-worker-1",
        "storm-lead",
        [212],
        "prd-primitives"
      ],
      ["ST-134", "no-casts lint fixture", "storm", "review", "storm-worker-2", "storm-lead", [213], "doc-house-rules"],
      ["ST-140", "Slice sidebar in apps/storm", "storm", "doing", "storm-worker-3", "storm-lead", [214], "prd-sidebar"],
      ["ST-141", "Orca's scrollbar, always visible", "spar", "doing", "storm-lead", "storm-pm", [], "prd-sidebar"],
      ["ST-136", "Gitea CI workflow", "storm", "todo", null, "storm-lead", [], "doc-ci"],
      ["ST-137", "Work queue dead letter", "storm", "todo", null, "storm-lead", [], "prd-primitives"],
      ["ST-138", "Topic fan-out for channels", "storm", "todo", null, "storm-lead", [], "prd-primitives"],
      ["ST-129", "Branded ids in kernel", "storm", "done", "storm-worker-1", "storm-lead", [205], "prd-primitives"],
      [
        "ST-130",
        "WorkQueue claims once per id",
        "storm",
        "done",
        "storm-worker-2",
        "storm-lead",
        [207],
        "prd-primitives"
      ],
      ["ST-132", "Inbox with wake rules", "storm", "done", "storm-worker-1", "storm-lead", [209], "prd-primitives"],
      ["ST-145", "Machine with typed transitions", "storm", "backlog", null, "storm-pm", [], "prd-primitives"],
      ["ST-146", "Ask slot with a timeout", "storm", "backlog", null, "storm-pm", [], "prd-primitives"],
      ["ST-144", "Design tokens on Spar", "spar", "backlog", null, "storm-pm", [], "prd-sidebar"],
      ["ST-143", "Storm actions as router tools", "sth-mcp", "backlog", null, "storm-pm", [], "doc-actions"]
    ]
  },
  {
    slice: "homelab",
    name: "Homelab tasks",
    store: "tk",
    sync: { state: "pending", note: "3 changes waiting to push to tk" },
    repos: ["homelab", "sth-bao"],
    rows: [
      [
        "HL-42",
        "Pin image digests for the arr stack",
        "homelab",
        "doing",
        "homelab-worker",
        "homelab-keeper",
        [88],
        "doc-runner"
      ],
      [
        "HL-41",
        "Restart the Gitea runner with the new token",
        "homelab",
        "todo",
        "homelab-keeper",
        null,
        [],
        "doc-runner"
      ],
      ["HL-43", "Prune old Unraid snapshots", "homelab", "todo", null, "homelab-keeper", [], "doc-runner"],
      ["HL-39", "Nightly Gitea snapshots", "homelab", "done", "homelab-keeper", null, [81], "doc-runner"],
      ["HL-44", "ssh-args for rsync in sth-bao", "sth-bao", "backlog", null, "homelab-keeper", [], null]
    ]
  },
  {
    slice: "media",
    name: "Media board",
    store: "linear",
    sync: { state: "ok", note: "Synced with Linear 2m ago" },
    repos: ["sth-encode", "media-stack"],
    rows: [
      ["MED-12", "Encode Akira to AV1", "sth-encode", "doing", "media-encoder", "media-pm", [], "doc-av1"],
      ["MED-13", "Probe rules for the watch folder", "media-stack", "todo", null, "media-pm", [], "doc-av1"],
      ["MED-11", "Encode Ghost in the Shell", "sth-encode", "done", "media-encoder", "media-pm", [], "doc-av1"],
      ["MED-14", "VMAF score in the Plex summary", "sth-encode", "backlog", null, "media-pm", [], null]
    ]
  },
  {
    slice: "atlas",
    name: "ATL board",
    store: "jira",
    sync: { state: "ok", note: "Synced with Jira 40s ago" },
    repos: ["atlas-web", "atlas-api", "atlas-e2e"],
    rows: [
      ["AT-318", "Facet counts in search", "atlas-web", "doing", "wt-search-facets", null, [4478], "prd-search"],
      [
        "AT-311",
        "Retry a declined card once",
        "atlas-api",
        "review",
        "wt-checkout-retry",
        null,
        [4471],
        "prd-checkout"
      ],
      [
        "AT-320",
        "Quarantine the flaky checkout test",
        "atlas-e2e",
        "review",
        "wt-flaky-e2e",
        null,
        [4480],
        "prd-checkout"
      ],
      ["AT-322", "Gift cards at checkout", "atlas-web", "todo", null, null, [], "prd-checkout"],
      ["AT-305", "Save cards for next time", "atlas-api", "done", null, null, [4402], "prd-checkout"],
      ["AT-324", "Search suggestions as you type", "atlas-web", "backlog", null, null, [], "prd-search"]
    ]
  },
  {
    slice: "beacon",
    name: "BC board",
    store: "jira",
    sync: { state: "pending", note: "1 change waiting to push to Jira" },
    repos: ["beacon-api", "beacon-web"],
    rows: [
      [
        "BC-77",
        "CSV export for invoices",
        "beacon-api",
        "review",
        "beacon-worker",
        "beacon-lead",
        [1042],
        "prd-export"
      ],
      ["BC-78", "Date range filter on the export", "beacon-api", "todo", null, "beacon-lead", [], "prd-export"],
      ["BC-79", "Email the export when it is ready", "beacon-api", "todo", null, "beacon-lead", [], "prd-export"],
      [
        "BC-74",
        "Invoice list behind a flag",
        "beacon-web",
        "done",
        "beacon-worker",
        "beacon-lead",
        [1021],
        "prd-export"
      ],
      ["BC-81", "Paginate the invoice list", "beacon-web", "backlog", null, "beacon-pm", [], "prd-export"]
    ]
  }
]

const meta: Readonly<Record<string, Meta>> = {
  "ST-131": { priority: "high", type: "feature", tags: ["primitives"] },
  "ST-134": { priority: "high", type: "bug", tags: ["lint"] },
  "ST-140": { priority: "high", type: "feature", tags: ["ui"] },
  "ST-141": { priority: "medium", type: "chore", tags: ["ui"], parent: "ST-140" },
  "ST-144": { priority: "low", type: "chore", tags: ["ui", "design"], parent: "ST-140" },
  "ST-136": { priority: "medium", type: "chore", tags: ["ci"] },
  "ST-137": { priority: "urgent", type: "feature", tags: ["primitives"], blockedBy: ["ST-131"], dueInHours: 6 },
  "ST-138": { priority: "medium", type: "feature", tags: ["primitives"], blockedBy: ["ST-131"], dueInHours: 72 },
  "ST-145": { priority: "medium", type: "feature", tags: ["primitives"], blockedBy: ["ST-137"] },
  "ST-146": { priority: "low", type: "feature", tags: ["primitives"] },
  "ST-143": { priority: "low", type: "feature" },
  "ST-129": { priority: "high", type: "feature", tags: ["primitives"] },
  "ST-130": { priority: "high", type: "feature", tags: ["primitives"] },
  "ST-132": { priority: "medium", type: "feature", tags: ["primitives"] },
  "HL-41": { priority: "high", type: "chore", tags: ["stack"], blockedBy: ["HL-42"], dueInHours: 6 },
  "HL-42": { priority: "medium", type: "chore", tags: ["stack"] },
  "MED-12": { priority: "medium", type: "task", tags: ["encode"] },
  "AT-311": { priority: "urgent", type: "feature", tags: ["checkout"] },
  "AT-320": { priority: "high", type: "bug", tags: ["checkout"] },
  "AT-322": { priority: "medium", type: "feature", tags: ["checkout"], blockedBy: ["AT-311"] },
  "AT-318": { priority: "medium", type: "feature", tags: ["search"] },
  "BC-77": { priority: "high", type: "feature", tags: ["export"] },
  "BC-78": { priority: "medium", type: "feature", tags: ["export"], blockedBy: ["BC-77"] },
  "BC-79": { priority: "medium", type: "feature", tags: ["export"], blockedBy: ["BC-77"], dueInHours: 48 },
  "BC-81": { priority: "low", type: "feature", tags: ["export"] }
}

const descriptions: Readonly<Record<string, string>> = {
  "ST-131":
    "Store every event as a row in one append-only SQL table. Ids are UUIDv7 from the Crypto service and unique; replay reads in id order, and a projection update commits in the same transaction as its append.",
  "ST-137":
    "A work-queue item that fails too many times moves to a dead-letter queue instead of retrying forever. The retry count comes from config.",
  "ST-140":
    "Render the slice sidebar in apps/storm from the mapping: slices only, each with its boss, a running rollup and the machines it spans.",
  "ST-141":
    "Copy Orca's scrollbar exactly: always visible, 12px, a square thumb with a 3px gap. Requested from the work Mac.",
  "HL-42":
    "Pin Sonarr, Radarr and the rest of the arr stack to the digests running now, so Renovate proposes every bump as a PR.",
  "MED-12": "Encode Akira (1988) to AV1 at crf 28 with the original audio copied, then hand it to Plex.",
  "AT-311":
    "On a soft decline, retry the charge once with the same idempotency key. Never retry a timeout or a hard decline.",
  "BC-77":
    "Stream invoices to CSV with amounts in integer cents and a currency column. Quote fields with commas and double inner quotes."
}

type CommentFixture = {
  readonly from: string
  readonly ago: number
  readonly text: string
  readonly reactions?: ReadonlyArray<readonly [string, number]>
  readonly replies?: ReadonlyArray<CommentFixture>
}

const comments: Readonly<Record<string, ReadonlyArray<CommentFixture>>> = {
  "ST-131": [
    {
      from: "storm-lead",
      ago: 120,
      text: "Replay sorted by insertion time and swapped two rows written in the same millisecond. Sort by id.",
      reactions: [["👍", 2]],
      replies: [{ from: "storm-worker-1", ago: 115, text: "@storm-lead agreed, fixing now." }]
    },
    {
      from: "storm-worker-1",
      ago: 60,
      text: "Sorted by id now, with a property test that shuffles writes inside one millisecond."
    },
    {
      from: "storm-lead",
      ago: 20,
      text: "Approved once the projection update is in the same transaction. PR 212 is waiting on that.",
      reactions: [["👀", 1]]
    }
  ],
  "ST-137": [
    { from: "storm-lead", ago: 180, text: "Asked Shane in the PM chat: 3 or 5 retries before an item dead-letters?" }
  ],
  "ST-140": [
    { from: "storm-worker-3", ago: 60, text: "Dev server up on :5173. Screenshot is in the PM chat." },
    { from: "storm-pm", ago: 12, text: "From Lena on Slack: the hover colour is a touch light in dark mode." }
  ],
  "ST-141": [
    { from: "storm-pm", ago: 40, text: "Came in from the work Mac; the reply goes back there when this lands." }
  ],
  "HL-42": [{ from: "homelab-keeper", ago: 60, text: "Snapshot Gitea first; then the media stack can go." }],
  "AT-311": [
    {
      from: "ana",
      ago: 180,
      text: "Can we see how often soft declines succeed on the second try before we turn this on for everyone?"
    },
    {
      from: "wt-checkout-retry",
      ago: 120,
      text: "Added a metric for retried charges and their outcome; it ships with PR 4471."
    }
  ],
  "BC-77": [
    {
      from: "priya",
      ago: 1440,
      text: "Finance wants the currency column right after the amount, please.",
      reactions: [["✅", 1]],
      replies: [{ from: "beacon-pm", ago: 1430, text: "@beacon-lead please hold the review for this." }]
    },
    { from: "beacon-lead", ago: 180, text: "One nit on the header order, otherwise good. Approve once it's moved." },
    { from: "beacon-worker", ago: 60, text: "Moved the currency column next to the amount." }
  ]
}

const people: Readonly<Record<string, { readonly name: string; readonly role: string }>> = {
  priya: { name: "Priya Raman", role: "PM" },
  ana: { name: "Ana Silva", role: "PM" }
}

const views: ReadonlyArray<readonly [name: string, shared: boolean, filter: Filter]> = [
  ["Everything", true, Filter.cases.Everything.make({})],
  ["Ready", true, Filter.cases.Ready.make({})],
  ["Blocked", true, Filter.cases.Blocked.make({})],
  ["Unassigned", true, Filter.cases.Unassigned.make({})],
  ["Bugs", false, Filter.cases.OfType.make({ type: "bug" })],
  ["Urgent and high", false, Filter.cases.AtLeast.make({ priority: "high" })]
]

export const viewer = NodeName.make("shane")

export const scriptedMoves: ReadonlyArray<readonly [at: Duration.Duration, key: string, status: Status]> = [
  [Duration.seconds(30), "ST-134", "done"],
  [Duration.seconds(45), "ST-136", "doing"]
]

const actorOf = (from: string): Actor =>
  Option.match(Option.fromNullishOr(people[from]), {
    onNone: () => NodeActor.make({ node: NodeName.make(from) }),
    onSome: (person) => PersonActor.make({ handle: PersonHandle.make(from), ...person })
  })

const boardOf = Effect.fnUntraced(function* (fixture: BoardFixture) {
  const id = yield* generateId(BoardId)

  return yield* Schema.decodeUnknownEffect(Board)({
    id,
    slice: fixture.slice,
    name: fixture.name,
    store: fixture.store,
    sync: fixture.sync,
    repos: fixture.repos,
    statuses
  })
})

const ticketOf = Effect.fnUntraced(function* (board: BoardId, row: Row) {
  const [key, title, repo, status, assignee, reviewer, pullRequests, doc] = row
  const extra = meta[key] ?? {}
  const id = yield* generateId(TicketId)
  const now = yield* DateTime.now

  return yield* Schema.decodeUnknownEffect(Ticket)({
    id,
    key,
    board,
    title,
    repo,
    status,
    ...(assignee === null ? {} : { assignee }),
    ...(reviewer === null ? {} : { reviewer }),
    pullRequests,
    ...(doc === null ? {} : { doc }),
    priority: extra.priority ?? "medium",
    type: extra.type ?? "task",
    tags: extra.tags ?? [],
    ...(extra.parent === undefined ? {} : { parent: extra.parent }),
    blockedBy: extra.blockedBy ?? [],
    ...(extra.dueInHours === undefined ? {} : { due: DateTime.add(now, { hours: extra.dueInHours }) })
  })
})

const commentOf = Effect.fnUntraced(function* (
  ticket: TicketKey,
  fixture: CommentFixture,
  replyTo: Option.Option<CommentIdType>
): Effect.fn.Return<ReadonlyArray<Comment>, never, SecureRandom.SecureRandom> {
  const id = yield* generateId(CommentId)
  const now = yield* DateTime.now

  const comment: Comment = {
    id,
    ticket,
    author: actorOf(fixture.from),
    at: DateTime.subtract(now, { minutes: fixture.ago }),
    text: fixture.text,
    reactions: (fixture.reactions ?? []).map(([emoji, count]) => ({ emoji, count })),
    ...Option.match(replyTo, { onNone: () => ({}), onSome: (parent) => ({ replyTo: parent }) })
  }

  const replies = yield* Effect.forEach(fixture.replies ?? [], (reply) => commentOf(ticket, reply, Option.some(id)))

  return [comment, ...replies.flat()]
})

type State = {
  readonly tickets: ReadonlyArray<Ticket>
  readonly comments: ReadonlyArray<Comment>
}

export const layer = Layer.effect(
  Work,
  Effect.gen(function* () {
    const built = yield* Effect.forEach(boards, (fixture) =>
      Effect.flatMap(boardOf(fixture), (board) =>
        Effect.map(
          Effect.forEach(fixture.rows, (row) => ticketOf(board.id, row)),
          (tickets) => ({ board, tickets })
        )
      )
    ).pipe(Effect.orDie)

    const known = built.map(({ board }) => board)

    const fixtureComments = yield* Effect.forEach(Object.entries(comments), ([key, list]) =>
      Effect.forEach(list, (fixture) => commentOf(TicketKey.make(key), fixture, Option.none()))
    )

    const savedViews: ReadonlyArray<SavedView> = yield* Effect.forEach(views, ([name, shared, filter]) =>
      Effect.map(generateId(SavedViewId), (id) => ({ id, name, shared, filter }))
    )

    const state = yield* SubscriptionRef.make<State>({
      tickets: built.flatMap(({ tickets }) => tickets),
      comments: fixtureComments.flat(2)
    })

    const random = yield* SecureRandom.SecureRandom

    const findBoard = (board: BoardId) =>
      Effect.mapError(
        Effect.fromNullishOr(known.find((candidate) => candidate.id === board)),
        () => new BoardNotFound({ board, message: `There is no board ${board}.` })
      )

    const findView = (view: SavedViewIdType) =>
      Effect.mapError(
        Effect.fromNullishOr(savedViews.find((candidate) => candidate.id === view)),
        () => new ViewNotFound({ view, message: `There is no saved view ${view}.` })
      )

    const findTicket = Effect.fnUntraced(function* (key: TicketKey) {
      const current = yield* SubscriptionRef.get(state)

      return yield* Effect.mapError(
        Effect.fromNullishOr(current.tickets.find((ticket) => ticket.key === key)),
        () => new TicketNotFound({ key, message: `There is no ticket ${key}.` })
      )
    })

    const onBoard = (board: BoardId, current: State) => current.tickets.filter((ticket) => ticket.board === board)

    const tickets = Effect.fn("Work.tickets")(function* (board: BoardId, view: Option.Option<SavedViewIdType>) {
      yield* findBoard(board)

      const filter = yield* Option.match(view, {
        onNone: () => Effect.succeed<Filter>(Filter.cases.Everything.make({})),
        onSome: (id) => Effect.map(findView(id), (found) => found.filter)
      })

      const current = yield* SubscriptionRef.get(state)

      return applyFilter(filter, onBoard(board, current))
    })

    const move = Effect.fn("Work.move")(function* (key: TicketKey, status: Status) {
      const ticket = yield* findTicket(key)
      const moved: Ticket = { ...ticket, status }
      yield* SubscriptionRef.update(state, (current) => ({
        ...current,
        tickets: current.tickets.map((candidate) => (candidate.key === key ? moved : candidate))
      }))

      return moved
    })

    const ticket = Effect.fn("Work.ticket")(function* (key: TicketKey) {
      const found = yield* findTicket(key)
      const current = yield* SubscriptionRef.get(state)

      return {
        ticket: found,
        description: descriptions[key] ?? "",
        comments: current.comments.filter((comment) => comment.ticket === key)
      }
    })

    const comment = Effect.fn("Work.comment")(function* (
      key: TicketKey,
      text: string,
      replyTo: Option.Option<CommentIdType>
    ) {
      yield* findTicket(key)

      const added = yield* commentOf(key, { from: viewer, ago: 0, text }, replyTo).pipe(
        Effect.provideService(SecureRandom.SecureRandom, random)
      )

      yield* SubscriptionRef.update(state, (current) => ({ ...current, comments: [...current.comments, ...added] }))

      return added[0] ?? (yield* Effect.die("a new comment is always made"))
    })

    yield* Fake.play(
      scriptedMoves.map(([at, key, status]) => Fake.step(at, Effect.ignore(move(TicketKey.make(key), status))))
    )

    return Work.of({
      boards: Effect.succeed(known),
      tickets,
      boardLive: (board) =>
        Stream.unwrap(
          Effect.as(
            findBoard(board),
            SubscriptionRef.changes(state).pipe(Stream.map((current) => onBoard(board, current)))
          )
        ),
      ticket,
      move,
      comment,
      savedViews: Effect.succeed(savedViews)
    })
  })
)
