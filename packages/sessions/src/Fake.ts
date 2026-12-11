import * as Fake from "@storm/framework/Fake.ts"
import { EntryId, NodeName, SessionId, generateId } from "@storm/kernel/Ids.ts"
import type {
  EntryId as EntryIdType,
  MessageId as MessageIdType,
  NodeName as NodeNameType,
  SessionId as SessionIdType
} from "@storm/kernel/Ids.ts"
import { Context, DateTime, Duration, Effect, Layer, Option, Schema, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import {
  AgentNotFound,
  AlreadyAnswered,
  NoSuchQuestion,
  NoSuchRequest,
  SessionNotFound,
  SessionSummary,
  Status,
  TranscriptEntry
} from "./Session.ts"
import type { AgentState } from "./Session.ts"
import { Sessions } from "./Sessions.ts"
import { batches } from "./Batches.ts"

type Step = readonly [at: number, state: AgentState, note: string]

type Row = readonly [
  harness: string,
  machine: string,
  ago: number,
  title: string,
  prompt: string,
  outcome: string,
  turns: number
]

const timelines: Readonly<Record<string, { readonly base: number; readonly steps: ReadonlyArray<Step> }>> = {
  "storm-pm": { base: 1260, steps: [[0, "working", "Keeping the primitives work moving"]] },
  "storm-lead": { base: 754, steps: [[0, "working", "Reviewing PR 212, the event log"]] },
  "storm-worker-1": { base: 1930, steps: [[0, "working", ""]] },
  "storm-worker-2": {
    base: 412,
    steps: [
      [0, "churning", ""],
      [24, "working", ""]
    ]
  },
  "storm-worker-3": {
    base: 0,
    steps: [
      [8, "starting", "Starting in a fresh worktree"],
      [11, "working", ""]
    ]
  },
  "homelab-keeper": { base: 330, steps: [[0, "working", "Rotating the Gitea runner token"]] },
  "homelab-worker": { base: 1220, steps: [[0, "churning", "Pinning image digests for media"]] },
  "media-pm": { base: 9100, steps: [[0, "asleep", "Nothing queued since Sunday's encodes"]] },
  "media-encoder": { base: 2710, steps: [[0, "working", "Encoding Akira to AV1, 61%"]] },
  "research-pm": {
    base: 0,
    steps: [
      [16, "starting", "Starting: compare terminal servers"],
      [18, "working", "Reading how Zellij keeps sessions alive"]
    ]
  },
  "research-scout": {
    base: 0,
    steps: [
      [20, "starting", "Starting in ~/code/storm"],
      [22, "working", "Cloning herdr-core and reach"]
    ]
  },
  "wt-checkout-retry": { base: 2400, steps: [[0, "working", ""]] },
  "wt-search-facets": { base: 640, steps: [[0, "churning", ""]] },
  "wt-flaky-e2e": { base: 5200, steps: [[0, "asleep", "Waiting for CI on the quarantine PR"]] },
  "beacon-pm": { base: 3300, steps: [[0, "working", "Planning the invoice export for this sprint"]] },
  "beacon-lead": { base: 980, steps: [[0, "working", "Reviewing PR 1042, CSV export"]] },
  "beacon-worker": { base: 1710, steps: [[0, "working", ""]] }
}

const rows: Readonly<Record<string, ReadonlyArray<Row>>> = {
  "storm-pm": [
    [
      "claude",
      "sthdev",
      180,
      "Slice sidebar brief",
      "Write the brief for slices in the sidebar: slices only, the team as cards.",
      "Brief written to docs/brief.md: the sidebar lists slices, the strip holds the team, and the board shows who has what.",
      14
    ],
    [
      "claude",
      "sthdev",
      1500,
      "Primitives plan",
      "Plan the primitives package: event log, work queue, inbox, machine, ask slot, projection.",
      "Six tickets, ordered so the event log lands first and everything else builds on it.",
      22
    ],
    [
      "codex",
      "mac-mini",
      2900,
      "What to copy from Orca's chat",
      "Read Orca's native chat and tell me what we should copy.",
      "The message rail, the session history panel and the steady layout. Notes are in spike-chat.",
      9
    ],
    [
      "pi",
      "sthdev",
      4400,
      "Team roster for Storm",
      "Who should be on the Storm slice?",
      "A PM, a lead and a pool of three workers; the lead starts a worker per ticket.",
      6
    ],
    [
      "claude",
      "sthdev",
      8700,
      "Naming the slices",
      "Name the slices: Storm, Homelab, Media, and the work ones.",
      "Storm, Homelab, Media and Research at home; Atlas and Beacon at work.",
      5
    ]
  ],
  "storm-lead": [
    [
      "claude",
      "sthdev",
      60,
      "Reviewing PR 212",
      "Review PR 212, the event log.",
      "Two comments: replay must sort by id, and the projection update belongs in the same transaction. Otherwise good.",
      11
    ],
    [
      "claude",
      "sthdev",
      900,
      "Handing out the first primitives tickets",
      "Hand out the first four primitives tickets.",
      "storm-worker-1 has ST-131 and storm-worker-2 has ST-134; the other two wait for a free worker.",
      8
    ],
    [
      "codex",
      "mac-mini",
      1700,
      "Why the cast fixture misses generics",
      "Why does the no-casts fixture miss generic casts?",
      "The rule only looks at as-expressions; angle-bracket casts are a different node. That is ST-134.",
      7
    ],
    [
      "claude",
      "sthdev",
      3000,
      "Moon task inputs",
      "Make every task rerun when the lint config changes.",
      "Added an upstream file group to every moon.yml and listed it in each task's inputs.",
      13
    ],
    [
      "pi",
      "sthdev",
      5800,
      "CI on the sthdev runner",
      "Set up CI on Gitea for the repo.",
      "check.yml runs bun install --frozen-lockfile, then heavy bun run check, on the sthdev runner.",
      10
    ]
  ],
  "storm-worker-1": [
    [
      "claude",
      "sthdev",
      40,
      "ST-131 event log",
      "Take ST-131: the event log as a plain SQL table.",
      "Append-only table with unique ids, a replay in id order, and a property test for the ordering.",
      19
    ],
    [
      "claude",
      "sthdev",
      1300,
      "Event log replay order",
      "Replay returns rows out of order under load.",
      "Replay sorted by insertion time, and two rows in one millisecond swapped. It sorts by id now.",
      9
    ],
    [
      "codex",
      "mac-mini",
      2600,
      "Migrations only add",
      "Write the first migration for the event log.",
      "migrations.ts creates the events table; later migrations may only add columns or tables.",
      6
    ],
    [
      "claude",
      "sthdev",
      4300,
      "Branded ids in kernel",
      "Add branded UUIDv7 ids to kernel.",
      "EventId, TicketId and AgentId, each made through the Crypto service.",
      8
    ]
  ],
  "storm-worker-2": [
    [
      "claude",
      "mac-mini",
      30,
      "ST-134 no-casts fixture",
      "Take ST-134: the no-casts fixture misses generic casts.",
      "Added the angle-bracket case to the fixture; the rule now reports both forms.",
      12
    ],
    [
      "claude",
      "mac-mini",
      700,
      "Lint failed on PR 213",
      "PR 213's lint job failed.",
      "An unused import in the fixture file. Fixed and pushed; try 2 is running.",
      5
    ],
    [
      "codex",
      "sthdev",
      2200,
      "Loading the house rules plugin",
      "The house rules plugin doesn't load under plain oxlint.",
      "It needs the effect-tsgo wrapper; plain oxlint has no effecttsgo rules. Noted in AGENTS.md.",
      7
    ],
    [
      "pi",
      "mac-mini",
      5100,
      "Fixtures that fail loudly",
      "Make lint fixtures fail when a rule reports nothing.",
      "The fixture test now fails with NoReport when an expected report is missing.",
      6
    ]
  ],
  "storm-worker-3": [
    [
      "claude",
      "sthdev",
      0,
      "ST-140 slice sidebar",
      "Take ST-140: the slice sidebar in apps/storm.",
      "The sidebar renders slices from the mapping; the dev server is up on :5173.",
      16
    ],
    [
      "claude",
      "sthdev",
      1900,
      "Design tokens on Spar",
      "Port the mockup's colours into design-system tokens.",
      "Tokens for chrome, canvas, surface and text in both themes, in Spar's token format.",
      9
    ],
    [
      "codex",
      "mac-mini",
      3500,
      "xterm.js behind the terminal service",
      "Wrap xterm.js behind the terminal service interface.",
      "A terminal service with open, write and resize; xterm.js is the only implementation for now.",
      11
    ],
    [
      "claude",
      "sthdev",
      6000,
      "Stories for the team cards",
      "Set up stories for the team cards.",
      "A story for each status: working, churning, starting, asleep and unreachable.",
      7
    ]
  ],
  "homelab-keeper": [
    [
      "claude",
      "sthdev",
      20,
      "Rotating the Gitea runner token",
      "Rotate the Gitea runner token.",
      "The new token is in OpenBao at shared/gitea/runner-token; the runner picks it up on restart.",
      8
    ]
  ],
  "media-encoder": [
    ["claude", "homelab", 300, "Encoding Akira", "Encode Akira to AV1.", "Encoding at crf 28, 61% done.", 3]
  ],
  "wt-checkout-retry": [
    [
      "claude",
      "work-mac",
      120,
      "AT-311 checkout retry",
      "Retry a declined card once.",
      "Retries once on a soft decline with the same idempotency key; PR 4471.",
      14
    ]
  ],
  "beacon-worker": [
    [
      "claude",
      "work-mac",
      150,
      "BC-77 CSV export",
      "Take BC-77: CSV export for invoices.",
      "Streams rows to CSV with integer cents; PR 1042 is in review.",
      12
    ]
  ]
}

const sketchSvg = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">',
  '<rect width="640" height="400" fill="#16181d"/>',
  '<rect x="16" y="16" width="140" height="368" rx="8" fill="#22252c"/>',
  '<rect x="172" y="16" width="452" height="300" rx="8" fill="#1c1f25"/>',
  '<rect x="172" y="332" width="452" height="52" rx="8" fill="#22252c"/>',
  '<text x="398" y="170" fill="#9aa4b2" font-family="sans-serif" font-size="20" text-anchor="middle">messages</text>',
  '<text x="398" y="364" fill="#9aa4b2" font-family="sans-serif" font-size="16" text-anchor="middle">composer</text>',
  "</svg>"
].join("")

const chatSketch = `data:image/svg+xml,${encodeURIComponent(sketchSvg)}`

const planDigest =
  "sha512:124b88dd0ea755e1e39ce9f401b36354f1ab3893a7fa67c19f78afc2f000cda8c4c454798d0627228e3ac128ed7b585c99d76920657273487734d060d0793b8e"

export const workerThreeStarts = Duration.seconds(8)

const agentsKnown = Object.keys(timelines).map((name) => NodeName.make(name))

type Built = {
  readonly summary: SessionSummary
  readonly transcript: ReadonlyArray<TranscriptEntry>
}

const settles =
  (ask: EntryIdType) =>
  (entry: TranscriptEntry): boolean => {
    if (TranscriptEntry.isAnyOf(["Answered"])(entry)) return entry.question === ask

    if (TranscriptEntry.isAnyOf(["SecretStored"])(entry)) return entry.request === ask

    return false
  }

const settled = (entries: ReadonlyArray<TranscriptEntry>, ask: EntryIdType): boolean => entries.some(settles(ask))

type Building = (id: EntryIdType) => TranscriptEntry

const entryOf = (build: Building) => Effect.map(generateId(EntryId), build)

const sessionOf = Effect.fnUntraced(function* (
  agent: string,
  [harness, machine, ago, title, prompt, outcome, turns]: Row
) {
  const id = yield* generateId(SessionId)
  const now = yield* DateTime.now
  const startedAt = DateTime.subtract(now, { minutes: ago })

  const summary = yield* Schema.decodeUnknownEffect(SessionSummary)({
    id,
    agent,
    harness,
    machine,
    startedAt,
    title,
    prompt,
    outcome,
    turns
  }).pipe(Effect.orDie)

  const asked = yield* entryOf((entry) =>
    TranscriptEntry.cases.UserTurn.make({ id: entry, at: startedAt, text: prompt })
  )

  const answered = yield* entryOf((entry) =>
    TranscriptEntry.cases.AgentTurn.make({ id: entry, at: startedAt, text: outcome })
  )

  const session: Built = { summary, transcript: [asked, answered] }

  return session
})

const statusOf = Effect.fnUntraced(function* (agent: string, base: number, [, state, note]: Step) {
  const now = yield* DateTime.now

  return yield* Schema.decodeEffect(Status)({
    agent,
    state,
    note,
    since: DateTime.subtract(now, { seconds: base })
  }).pipe(Effect.orDie)
})

const changedStatuses = Stream.mapAccum(
  (): Readonly<Record<string, Status>> => ({}),
  (seen: Readonly<Record<string, Status>>, next: Readonly<Record<string, Status>>) =>
    [next, Object.values(next).filter((status) => seen[status.agent] !== status)] as const
)

const tellTool = (to: NodeNameType): string => `tell_${to.replaceAll("-", "_")}`

const toldSummary = Schema.encodeSync(Schema.fromJsonString(Schema.Struct({ text: Schema.String })))

export class Letters extends Context.Service<
  Letters,
  {
    readonly heard: (agent: NodeNameType, text: string) => Effect.Effect<void>
    readonly told: (agent: NodeNameType, to: NodeNameType, text: string, message: MessageIdType) => Effect.Effect<void>
  }
>()("storm/sessions/Fake/Letters") {}

export const layer = Layer.effectContext(
  Effect.gen(function* () {
    const random = yield* SecureRandom.SecureRandom

    const built = yield* Effect.forEach(Object.entries(rows), ([agent, list]) =>
      Effect.forEach(list, (row) => sessionOf(agent, row))
    ).pipe(Effect.map((all) => all.flat()))

    const current = (agent: string): SessionIdType | undefined =>
      built.find((session) => session.summary.agent === agent)?.summary.id

    const linked = (status: Status): Status =>
      Option.match(Option.fromNullishOr(current(status.agent)), {
        onNone: () => status,
        onSome: (session) => ({ ...status, session })
      })

    const startedNow = yield* Effect.forEach(
      Object.entries(timelines).flatMap(([agent, { base, steps }]) =>
        steps.filter(([at]) => at === 0).map((step) => [agent, base, step] as const)
      ),
      ([agent, base, step]) => Effect.map(statusOf(agent, base, step), linked)
    )

    const statuses = yield* SubscriptionRef.make<Readonly<Record<string, Status>>>(
      Object.fromEntries(startedNow.map((status) => [status.agent, status]))
    )

    const transcripts = yield* SubscriptionRef.make<Readonly<Record<string, ReadonlyArray<TranscriptEntry>>>>(
      Object.fromEntries(built.map(({ summary, transcript }) => [summary.id, transcript]))
    )

    const note = (session: SessionIdType, build: Building) =>
      Effect.flatMap(Effect.provideService(entryOf(build), SecureRandom.SecureRandom, random), (entry) =>
        SubscriptionRef.update(transcripts, (all) => ({ ...all, [session]: [...(all[session] ?? []), entry] }))
      )

    const become = (agent: string, step: Step) =>
      Effect.flatMap(Effect.map(statusOf(agent, 0, step), linked), (status) =>
        SubscriptionRef.update(statuses, (all) => ({ ...all, [agent]: status }))
      )

    const workerThree = current("storm-worker-3") ?? (yield* Effect.die("storm-worker-3 has no session"))
    yield* Fake.play([
      ...Object.entries(timelines).flatMap(([agent, { steps }]) =>
        steps
          .filter(([seconds]) => seconds > 0)
          .map((step) => Fake.step(Duration.seconds(step[0]), become(agent, step)))
      ),
      Fake.step(
        Duration.seconds(12),
        Effect.flatMap(DateTime.now, (now) =>
          note(workerThree, (id) =>
            TranscriptEntry.cases.ToolCall.make({ id, at: now, tool: "bash", summary: "bun run --cwd apps/storm dev" })
          )
        )
      )
    ])

    const known = Effect.fnUntraced(function* (session: SessionIdType) {
      const all = yield* SubscriptionRef.get(transcripts)

      return yield* Effect.mapError(
        Effect.fromNullishOr(all[session]),
        () => new SessionNotFound({ session, message: `There is no session ${session}.` })
      )
    })

    const newestOf = (agent: string): SessionIdType | undefined =>
      built
        .filter(({ summary }) => summary.agent === agent)
        .toSorted((left, right) => right.summary.startedAt.epochMilliseconds - left.summary.startedAt.epochMilliseconds)
        .at(0)?.summary.id

    const newest = newestOf("storm-pm")
    const asked = yield* DateTime.now
    yield* Effect.forEach(newest === undefined ? [] : [newest], (session) =>
      Effect.forEach(
        [
          (id: EntryIdType) =>
            TranscriptEntry.cases.ToolCall.make({
              id,
              at: asked,
              tool: "tell_storm_lead",
              summary: '{"text":"Take the chat screen after the rail"}'
            }),
          (id: EntryIdType) =>
            TranscriptEntry.cases.UserTurn.make({ id, at: asked, text: "storm-lead: On it, after the rail lands" }),
          (id: EntryIdType) =>
            TranscriptEntry.cases.Question.make({
              id,
              at: asked,
              question: "Which should I build first, the message rail or the composer?",
              options: ["The message rail", "The composer"]
            }),
          (id: EntryIdType) =>
            TranscriptEntry.cases.SecretAsked.make({
              id,
              at: asked,
              name: "Gitea token",
              reason: "to open pull requests on Gitea as storm-pm",
              path: "shared/gitea/storm-pm-token"
            }),
          (id: EntryIdType) =>
            TranscriptEntry.cases.Image.make({ id, at: asked, caption: "Chat screen sketch", src: chatSketch }),
          (id: EntryIdType) =>
            TranscriptEntry.cases.ToolCall.make({
              id,
              at: asked,
              tool: "tell_storm_window",
              summary: `{"text":"The rail goes first. Its plan's digest is ${planDigest}"}`
            }),
          (id: EntryIdType) =>
            TranscriptEntry.cases.AgentTurn.make({
              id,
              at: asked,
              text: "I replied to storm-window with the plan's path."
            })
        ],
        (build) => note(session, build),
        { discard: true }
      )
    )

    const answer = Effect.fn("Sessions.answer")(function* (
      session: SessionIdType,
      question: EntryIdType,
      text: string
    ) {
      const entries = yield* known(session)

      if (!entries.some((entry) => TranscriptEntry.isAnyOf(["Question"])(entry) && entry.id === question)) {
        return yield* new NoSuchQuestion({
          session,
          question,
          message: `There is no question ${question} in ${session}.`
        })
      }

      if (settled(entries, question)) {
        return yield* new AlreadyAnswered({ session, entry: question, message: `${question} is already answered.` })
      }

      const at = yield* DateTime.now
      yield* note(session, (id) => TranscriptEntry.cases.Answered.make({ id, at, question, answer: text }))
    })

    const storeSecret = Effect.fn("Sessions.storeSecret")(function* (session: SessionIdType, request: EntryIdType) {
      const entries = yield* known(session)

      if (!entries.some((entry) => TranscriptEntry.isAnyOf(["SecretAsked"])(entry) && entry.id === request)) {
        return yield* new NoSuchRequest({
          session,
          request,
          message: `There is no secret request ${request} in ${session}.`
        })
      }

      if (settled(entries, request)) {
        return yield* new AlreadyAnswered({ session, entry: request, message: `${request} is already stored.` })
      }

      const at = yield* DateTime.now
      yield* note(session, (id) => TranscriptEntry.cases.SecretStored.make({ id, at, request }))
    })

    const heard = (agent: NodeNameType, text: string) =>
      Option.match(Option.fromNullishOr(newestOf(agent)), {
        onNone: () => Effect.void,
        onSome: (session) =>
          Effect.flatMap(DateTime.now, (at) =>
            note(session, (id) => TranscriptEntry.cases.UserTurn.make({ id, at, text }))
          )
      })

    const told = (agent: NodeNameType, to: NodeNameType, text: string, message: MessageIdType) =>
      Option.match(Option.fromNullishOr(newestOf(agent)), {
        onNone: () => Effect.void,
        onSome: (session) =>
          Effect.flatMap(DateTime.now, (at) =>
            note(session, (id) =>
              TranscriptEntry.cases.ToolCall.make({
                id,
                at,
                tool: tellTool(to),
                summary: toldSummary({ text }),
                message
              })
            )
          )
      })

    const sessions = Sessions.of({
      agents: Effect.map(SubscriptionRef.get(statuses), (all) => Object.values(all)),
      statuses: SubscriptionRef.changes(statuses).pipe(changedStatuses),
      sessions: Effect.fn("Sessions.sessions")(function* (agent: NodeNameType) {
        yield* Effect.mapError(
          Effect.fromNullishOr(agentsKnown.find((name) => name === agent)),
          () => new AgentNotFound({ agent, message: `There is no agent ${agent}.` })
        )

        return built
          .filter(({ summary }) => summary.agent === agent)
          .map(({ summary }) => summary)
          .toSorted((left, right) => right.startedAt.epochMilliseconds - left.startedAt.epochMilliseconds)
      }),
      transcript: (session) =>
        Stream.unwrap(
          Effect.as(
            known(session),
            SubscriptionRef.changes(transcripts).pipe(
              Stream.map((all) => all[session] ?? []),
              Fake.appended
            )
          )
        ),
      transcriptBatches: (session) =>
        Stream.unwrap(
          Effect.as(
            known(session),
            batches(SubscriptionRef.changes(transcripts).pipe(Stream.map((all) => [all[session] ?? []])))
          )
        ),
      answer,
      storeSecret: (session, request) => storeSecret(session, request)
    })

    return Context.make(Sessions, sessions).pipe(Context.add(Letters, Letters.of({ heard, told })))
  })
)
