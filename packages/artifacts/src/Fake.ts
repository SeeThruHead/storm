import { NodeActor, PersonActor } from "@storm/kernel/Actor.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { DocId, DocSpaceId, NodeName, PersonHandle, TicketKey, generateId } from "@storm/kernel/Ids.ts"
import type { DocSlug, DocSpaceId as DocSpaceIdType } from "@storm/kernel/Ids.ts"
import { DateTime, Effect, Layer, Option, Predicate, Ref, Schema } from "effect"
import { Artifacts } from "./Artifacts.ts"
import { Block, ChecklistItem, DocNotFound, DocSpace, DocSpaceNotFound, DocSummary } from "./Doc.ts"
import type { Doc } from "./Doc.ts"

type DocFixture = {
  readonly slug: string
  readonly kind: "prd" | "doc"
  readonly title: string
  readonly owner: string
  readonly ago: number
  readonly state?: "draft" | "approved"
  readonly target?: string
  readonly blocks: ReadonlyArray<object>
}

type SpaceFixture = {
  readonly slice: string
  readonly target: string
  readonly sync: { readonly state: string; readonly note: string }
  readonly docs: ReadonlyArray<DocFixture>
}

const h = (text: string) => Block.cases.Heading.make({ text })
const p = (text: string) => Block.cases.Paragraph.make({ text })

const tickets = (...keys: ReadonlyArray<string>) =>
  Block.cases.Tickets.make({ keys: keys.map((key) => TicketKey.make(key)) })

const check = (...items: ReadonlyArray<string | readonly [boolean, string]>) =>
  Block.cases.Checklist.make({
    items: items.map((item) =>
      Predicate.isString(item)
        ? ChecklistItem.cases.TicketItem.make({ key: TicketKey.make(item) })
        : ChecklistItem.cases.TextItem.make({ done: item[0], text: item[1] })
    )
  })

const spaces: ReadonlyArray<SpaceFixture> = [
  {
    slice: "storm",
    target: "storm",
    sync: { state: "local", note: "Storm's own store" },
    docs: [
      {
        slug: "prd-primitives",
        kind: "prd",
        title: "Primitives under the contexts",
        owner: "storm-pm",
        ago: 20,
        state: "approved",
        target: "the storm node on STHDEV",
        blocks: [
          p(
            "Every bounded context in Storm is built from the same few building blocks: an event log, a work queue, a topic, an inbox, a state machine, an ask slot, timers and projections. Build them once, over Effect, and every context reads the same way."
          ),
          h("What ships"),
          check("ST-129", "ST-130", "ST-132", "ST-131", "ST-137", "ST-138", "ST-145", "ST-146"),
          h("Rules that hold"),
          p(
            "Nothing is stored that can be computed. Every key is a branded UUIDv7 made through the Crypto service. A projection is a cache rebuilt from the log on start."
          ),
          h("Open question"),
          p(
            "How many retries before a work-queue item dead-letters? storm-lead asked Shane in the PM chat; the answer goes into this ticket:"
          ),
          tickets("ST-137")
        ]
      },
      {
        slug: "prd-sidebar",
        kind: "prd",
        title: "Slice sidebar and team cards",
        owner: "storm-pm",
        ago: 60,
        state: "approved",
        target: "the storm web app",
        blocks: [
          p(
            "The sidebar lists slices only. The team lives as cards across the top; the board on the right follows the agent you pick."
          ),
          h("What ships"),
          check("ST-140", "ST-141", "ST-144", [false, "Lena's token sheet attached"]),
          h("From Shane's sketch"),
          p("Slices only, no workers in the sidebar. Clicking a card opens that agent's chat.")
        ]
      },
      {
        slug: "doc-house-rules",
        kind: "doc",
        title: "House rules and the linter",
        owner: "storm-lead",
        ago: 1440,
        blocks: [
          p(
            "packages/lint/house-rules.ts is an oxlint JS plugin; each rule has fixtures checked by a test that fails with NoReport when an expected report is missing."
          ),
          h("Running it"),
          p("Always through effect-tsgo's lint wrapper. Plain oxlint has no effecttsgo rules."),
          tickets("ST-134")
        ]
      },
      {
        slug: "doc-ci",
        kind: "doc",
        title: "CI on the sthdev runner",
        owner: "storm-lead",
        ago: 2880,
        blocks: [
          p(
            "check.yml runs bun install with a frozen lockfile, then heavy bun run check, on the sthdev runner. Markdown and ticket-only commits skip it."
          ),
          tickets("ST-136")
        ]
      },
      {
        slug: "doc-actions",
        kind: "doc",
        title: "Actions: one definition, three transports",
        owner: "storm-pm",
        ago: 4320,
        blocks: [
          p(
            "An action is defined once and gives an RPC, a CLI command and an MCP tool. The router exposes Storm's actions to every harness."
          ),
          tickets("ST-143")
        ]
      }
    ]
  },
  {
    slice: "homelab",
    target: "obsidian",
    sync: { state: "ok", note: "Synced with the Obsidian vault on STHDEV 1m ago" },
    docs: [
      {
        slug: "doc-runner",
        kind: "doc",
        title: "Runbook: the Gitea runner",
        owner: "homelab-keeper",
        ago: 60,
        blocks: [
          p(
            "The runner on STHDEV registers with a token from OpenBao at shared/gitea/runner-token. Restart it only when nothing is queued."
          ),
          h("Before touching it"),
          check("HL-39", [true, "Snapshot Gitea's data on Unraid"], "HL-41"),
          tickets("HL-42", "HL-43")
        ]
      }
    ]
  },
  {
    slice: "media",
    target: "notion",
    sync: { state: "ok", note: "Synced with Notion 3m ago" },
    docs: [
      {
        slug: "doc-av1",
        kind: "doc",
        title: "AV1 settings for anime",
        owner: "media-pm",
        ago: 1500,
        blocks: [
          p(
            "crf 28 with film grain synthesis off keeps line art clean. Audio is copied as it is; nothing is deleted until Plex has the encode."
          ),
          tickets("MED-12", "MED-11", "MED-13")
        ]
      }
    ]
  },
  {
    slice: "atlas",
    target: "notion",
    sync: { state: "ok", note: "Synced with the work Notion 2m ago" },
    docs: [
      {
        slug: "prd-checkout",
        kind: "prd",
        title: "Checkout reliability",
        owner: "ana",
        ago: 2880,
        state: "approved",
        target: "atlas production",
        blocks: [
          p("Fewer failed checkouts without ever charging twice."),
          check("AT-305", "AT-311", "AT-320", "AT-322")
        ]
      },
      {
        slug: "prd-search",
        kind: "prd",
        title: "Search facets",
        owner: "ana",
        ago: 5760,
        state: "draft",
        target: "atlas production",
        blocks: [p("Facet counts beside search results, then suggestions as you type."), tickets("AT-318", "AT-324")]
      }
    ]
  },
  {
    slice: "beacon",
    target: "notion",
    sync: { state: "ok", note: "Synced with the work Notion 5m ago" },
    docs: [
      {
        slug: "prd-export",
        kind: "prd",
        title: "Invoice export",
        owner: "beacon-pm",
        ago: 40,
        state: "approved",
        target: "beacon on staging, then production",
        blocks: [
          p("Finance exports invoices as CSV for any date range, and gets an email when a big export is ready."),
          h("What ships"),
          check("BC-74", "BC-77", "BC-78", "BC-79", "BC-81"),
          h("Rules"),
          p("Amounts are integer cents with a currency column right after the amount. Fields with commas are quoted.")
        ]
      },
      {
        slug: "doc-beacon-api",
        kind: "doc",
        title: "Beacon API conventions",
        owner: "beacon-lead",
        ago: 10080,
        blocks: [p("Every list endpoint pages with a cursor; money is integer cents everywhere."), tickets("BC-81")]
      }
    ]
  }
]

const people: Readonly<Record<string, { readonly name: string; readonly role: string }>> = {
  ana: { name: "Ana Silva", role: "PM" }
}

const ownerOf = (owner: string): Actor =>
  Option.match(Option.fromNullishOr(people[owner]), {
    onNone: () => NodeActor.make({ node: NodeName.make(owner) }),
    onSome: (person) => PersonActor.make({ handle: PersonHandle.make(owner), ...person })
  })

const docOf = Effect.fnUntraced(function* (space: DocSpaceIdType, fixture: DocFixture) {
  const id = yield* generateId(DocId)
  const now = yield* DateTime.now

  const summary = yield* Schema.decodeEffect(DocSummary)({
    id,
    slug: fixture.slug,
    space,
    kind: fixture.kind,
    title: fixture.title,
    owner: ownerOf(fixture.owner),
    updatedAt: DateTime.subtract(now, { minutes: fixture.ago }),
    ...(fixture.state === undefined ? {} : { state: fixture.state }),
    ...(fixture.target === undefined ? {} : { target: fixture.target })
  })

  const blocks = yield* Schema.decodeUnknownEffect(Schema.Array(Block))(fixture.blocks)

  const doc: Doc = { summary, blocks }

  return doc
})

const spaceOf = Effect.fnUntraced(function* (fixture: SpaceFixture) {
  const id = yield* generateId(DocSpaceId)

  const space = yield* Schema.decodeUnknownEffect(DocSpace)({
    id,
    slice: fixture.slice,
    target: fixture.target,
    sync: fixture.sync
  })

  const docs = yield* Effect.forEach(fixture.docs, (doc) => docOf(id, doc))

  return { space, docs }
})

export const layer = Layer.effect(
  Artifacts,
  Effect.gen(function* () {
    const built = yield* Effect.forEach(spaces, spaceOf).pipe(Effect.orDie)
    const known = built.map(({ space }) => space)
    const docs = yield* Ref.make<ReadonlyArray<Doc>>(built.flatMap((entry) => entry.docs))

    const findDoc = Effect.fn("Artifacts.doc")(function* (slug: DocSlug) {
      const all = yield* Ref.get(docs)

      return yield* Effect.mapError(
        Effect.fromNullishOr(all.find((doc) => doc.summary.slug === slug)),
        () => new DocNotFound({ doc: slug, message: `There is no doc ${slug}.` })
      )
    })

    const inSpace = Effect.fn("Artifacts.docs")(function* (space: DocSpaceIdType) {
      yield* Effect.mapError(
        Effect.fromNullishOr(known.find((candidate) => candidate.id === space)),
        () => new DocSpaceNotFound({ space, message: `There is no doc space ${space}.` })
      )
      const all = yield* Ref.get(docs)

      return all.filter((doc) => doc.summary.space === space).map((doc) => doc.summary)
    })

    const edit = Effect.fn("Artifacts.edit")(function* (slug: DocSlug, blocks: ReadonlyArray<Block>) {
      const found = yield* findDoc(slug)
      const now = yield* DateTime.now
      const edited: Doc = { summary: { ...found.summary, updatedAt: now }, blocks }
      yield* Ref.update(docs, (all) => all.map((doc) => (doc.summary.slug === slug ? edited : doc)))

      return edited
    })

    return Artifacts.of({
      spaces: Effect.succeed(known),
      docs: inSpace,
      doc: findDoc,
      edit
    })
  })
)
