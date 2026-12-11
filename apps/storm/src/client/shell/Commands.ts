import { Node } from "@storm/graph/Definition.ts"
import { UserAction } from "./Outbox.ts"
import { Ref } from "@storm/kernel/Ref.ts"
import { AnswerQuestion } from "@storm/sessions/Actions.ts"
import { EventKind } from "@storm/graph/Events.ts"
import { ActionKey, EventId, FactId, MarkId, NodeName, TerminalId, generateId } from "@storm/kernel/Ids.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { Fact } from "@storm/timeline/Fact.ts"
import { SecureRandom } from "effect/crypto"
import { DateTime, Effect, Option, Predicate, Schema } from "effect"
import {
  chatAgent,
  closing,
  currentSlice,
  slices,
  cards,
  paneFolder,
  promptKeys,
  windowOf,
  windowOwner,
  isWired
} from "./Derive.ts"
import { Live, Page } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { Category, Level, Since } from "./TimelineRows.ts"
import { StormApi } from "./StormApi.ts"
import { followFeed, olderRows } from "./TimelineFollow.ts"
import { OutboxSender } from "./OutboxSender.ts"
import { refreshTerminals } from "./TerminalList.ts"

export type Needs = Live | StormApi | OutboxSender

export type Asked = {
  readonly name: string
  readonly runAsked: (args: Schema.Json) => Effect.Effect<void, never, Needs>
}

export type Command<A, I> = Asked & {
  readonly args: Schema.Codec<A, I>
  readonly run: (args: A) => Effect.Effect<void, never, Needs>
}

export const isAsked = (value: unknown): value is Asked =>
  Predicate.hasProperty(value, "name") && Predicate.hasProperty(value, "runAsked")

export const define = <A, I>(
  name: string,
  args: Schema.Codec<A, I>,
  run: (args: A) => Effect.Effect<void, never, Needs>
): Command<A, I> => {
  const checked = Schema.decodeUnknownEffect(Schema.toType(args))

  return {
    name,
    args,
    run,
    runAsked: (asked) =>
      checked(asked).pipe(
        Effect.flatMap(run),
        Effect.catchTag("SchemaError", (problem) => Effect.logWarning(`${name} was asked with bad args`, problem))
      )
  }
}

const wrapped = (index: number, length: number): number => ((index % length) + length) % length

const pickSliceAt = Effect.fn("Commands.sliceAt")(function* (index: number) {
  const live = yield* Live
  const state = yield* live.state.get
  const all = slices(state)
  const target = all[index]

  if (target === undefined) return
  yield* live.commands.slicePicked(target.node)
})

export const pickSlice = define("slice.pick", Schema.Struct({ slice: NodeName }), ({ slice }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.slicePicked(slice))
)

export const sliceAt = define("slice.at", Schema.Struct({ index: Schema.Int }), ({ index }) => pickSliceAt(index))

export const nextSlice = define("slice.next", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const all = slices(state)

    const at = Option.match(currentSlice(state), {
      onNone: () => -1,
      onSome: (slice) => all.findIndex((other) => other.node === slice.node)
    })

    yield* pickSliceAt(wrapped(at + 1, Math.max(all.length, 1)))
  })
)

export const pickAgent = define("agent.pick", Schema.Struct({ agent: Schema.NullOr(NodeName) }), ({ agent }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.agentPicked(agent))
)

export const stepAgent = define(
  "agent.step",
  Schema.Struct({ by: Schema.Literals([-1, 1]) }),
  Effect.fn("Commands.stepAgent")(function* ({ by }: { readonly by: -1 | 1 }) {
    const live = yield* Live
    const state = yield* live.state.get
    const all = cards(state)
    const at = all.findIndex((card) => card.node === state.viewer.agent)
    const from = at === -1 && by === -1 ? 0 : at
    const target = all[wrapped(from + by, Math.max(all.length, 1))]

    if (target === undefined) return
    yield* live.commands.agentPicked(target.node)
  })
)

const opened = Effect.fn("Commands.opened")(function* (page: Page | null) {
  const live = yield* Live

  if (page === "timeline") yield* live.commands.timelineLevelSet(Level.cases.Everything.make({}))
  yield* live.commands.pageOpened(page)
})

export const openPage = define("page.open", Schema.Struct({ page: Schema.NullOr(Page) }), ({ page }) => opened(page))

const levelHere = (state: LiveState): Level => {
  if (state.viewer.agent !== null) return Level.cases.OneAgent.make({ agent: state.viewer.agent })

  return Option.match(currentSlice(state), {
    onNone: (): Level => Level.cases.Everything.make({}),
    onSome: (slice): Level => Level.cases.OneGroup.make({ group: slice.node })
  })
}

export const openTimelineHere = define("timeline.here", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    yield* live.commands.timelineLevelSet(levelHere(state))
    yield* live.commands.pageOpened("timeline")
  })
)

export const nextScreen = define("screen.next", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const at = state.screens.findIndex((screen) => screen.name === state.viewer.screen)
    const target = state.screens[wrapped(at + 1, Math.max(state.screens.length, 1))]

    if (target === undefined) return
    yield* live.commands.screenUsed(target.name)
  })
)

const startingSize = { cols: 80, rows: 24 }

const queued = (action: UserAction) => Effect.flatMap(Effect.service(OutboxSender), (outbox) => outbox.queue(action))

export const splitPane = define("pane.split", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const owner = windowOwner(state)

    if (Option.isNone(owner)) return
    const folder = paneFolder(state)
    const title = Option.match(chatAgent(state), { onNone: () => "shell", onSome: (agent) => `shell for ${agent}` })
    yield* queued(
      UserAction.cases.StartTerminal.make({
        payload: {
          owner: owner.value,
          size: startingSize,
          title,
          ...Option.match(folder, { onNone: () => ({}), onSome: (cwd) => ({ cwd }) })
        }
      })
    )
  })
)

export const closePane = define("pane.close", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const pane = closing(state)

    if (Option.isNone(pane)) return
    yield* queued(UserAction.cases.StopTerminal.make({ payload: { id: pane.value.id } }))
  })
)

export const showTerminals = define("terminals.show", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    const agent = chatAgent(state)

    if (Option.isNone(agent)) return
    yield* live.commands.terminalsShown(agent.value)
    yield* refreshTerminals
  })
)

export const refreshTerminalList = define("terminals.refresh", Schema.Struct({}), () => refreshTerminals)

export const pickPane = define("pane.pick", Schema.Struct({ pane: TerminalId }), ({ pane }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.panePicked(pane))
)

export const send = define(
  "chat.send",
  Schema.Struct({ text: Schema.NonEmptyString }),
  Effect.fn("Commands.send")(function* ({ text }: { readonly text: string }) {
    const live = yield* Live
    const state = yield* live.state.get
    const window = windowOf(state)

    if (Option.isNone(window) || !isWired(state)) return
    yield* queued(UserAction.cases.SendFromWindow.make({ payload: { window: window.value, text } }))
  })
)

export const retryAction = define("outbox.retry", Schema.Struct({ key: ActionKey }), ({ key }) =>
  Effect.flatMap(Effect.service(OutboxSender), (outbox) => outbox.retry(key))
)

export const discardAction = define("outbox.discard", Schema.Struct({ key: ActionKey }), ({ key }) =>
  Effect.flatMap(Effect.service(OutboxSender), (outbox) => outbox.discard(key))
)

export const pickPrompt = define("prompt.pick", Schema.Struct({ key: Schema.String }), ({ key }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.promptPicked(key))
)

export const stepPrompt = define(
  "prompt.step",
  Schema.Struct({ by: Schema.Literals([-1, 1]) }),
  Effect.fn("Commands.stepPrompt")(function* ({ by }: { readonly by: -1 | 1 }) {
    const live = yield* Live
    const state = yield* live.state.get
    const keys = promptKeys(state)
    const at = keys.indexOf(state.viewer.prompt ?? keys.at(-1) ?? "")
    const target = keys[Math.min(Math.max(at + by, 0), keys.length - 1)]

    if (target === undefined) return
    yield* live.commands.promptPicked(target)
  })
)

const isAgent = (state: LiveState, node: NodeName): boolean =>
  Option.exists(Option.fromNullishOr(state.graph.nodes[node]), Node.isAnyOf(["Agent"]))

export const chatFor = (state: LiveState, from: NodeName, to: NodeName): Option.Option<NodeName> =>
  Option.orElse(
    Option.liftPredicate(to, (node) => isAgent(state, node)),
    () => Option.liftPredicate(from, (node) => isAgent(state, node))
  )

export const openChat = Effect.fn("Commands.openChat")(function* (slice: NodeName, agent: Option.Option<NodeName>) {
  const live = yield* Live
  yield* live.commands.slicePicked(slice)
  yield* Option.match(agent, { onNone: () => Effect.void, onSome: live.commands.agentPicked })
})

const openTerminal = Effect.fn("Commands.openTerminal")(function* (id: TerminalId) {
  const live = yield* Live
  const state = yield* live.state.get
  const terminal = state.terminals.find((known) => known.id === id)

  if (terminal === undefined) return
  yield* live.commands.agentPicked(terminal.owner)

  if (!state.viewer.shownTerminals.includes(terminal.owner)) yield* live.commands.terminalsShown(terminal.owner)
  yield* live.commands.panePicked(id)
})

const follow = Effect.fn("Commands.follow")(function* (fact: Fact) {
  const live = yield* Live
  const state = yield* live.state.get
  const ref = fact.ref

  if (Ref.isAnyOf(["MessageRef"])(ref)) return yield* openChat(fact.slice, chatFor(state, ref.from, ref.to))

  if (Ref.isAnyOf(["TerminalRef"])(ref)) return yield* openTerminal(ref.terminal)

  if (Ref.isAnyOf(["RoomRef"])(ref)) return yield* openChat(ref.slice, Option.none())
})

export const openFact = define(
  "timeline.open",
  Schema.Struct({ fact: FactId }),
  Effect.fn("Commands.openFact")(function* ({ fact }: { readonly fact: FactId }) {
    const live = yield* Live
    const state = yield* live.state.get
    const found = [...state.feed.waiting, ...state.feed.rows].find((known) => known.id === fact)

    if (found === undefined) return
    yield* follow(found)
  })
)

export const toggleTimelineKind = define("timeline.kind", Schema.Struct({ kind: Category }), ({ kind }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.timelineKindToggled(kind))
)

export const setTimelineAgent = define(
  "timeline.agent",
  Schema.Struct({ agent: Schema.NullOr(Schema.String) }),
  ({ agent }) => Effect.flatMap(Effect.service(Live), (live) => live.commands.timelineAgentSet(agent))
)

export const setTimelineSince = define(
  "timeline.since",
  Schema.Struct({ since: Since }),
  Effect.fn("Commands.setTimelineSince")(function* ({ since }: { readonly since: Since }) {
    const live = yield* Live
    const now = yield* DateTime.now
    yield* live.commands.clockTicked(now)
    yield* live.commands.timelineSinceSet(since)
  })
)

export const pauseTimeline = define("timeline.pause", Schema.Struct({ paused: Schema.Boolean }), ({ paused }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.timelinePaused(paused))
)

export const catchUpTimeline = define("timeline.catch-up", Schema.Struct({}), () =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.timelineCaughtUp())
)

export const followTimeline = define("timeline.follow", Schema.Struct({}), () => followFeed())

export const loadOlderTimeline = define("timeline.older", Schema.Struct({}), () => olderRows())

export const recordFact = define("timeline.record", Schema.Struct({ fact: Fact }), ({ fact }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.factArrived(fact))
)

export const LevelPick = Schema.Literals(["everything", "group", "agent"])

export type LevelPick = typeof LevelPick.Type

const levelOf = (state: LiveState, pick: LevelPick): Level => {
  const here = levelHere(state)

  if (pick === "agent") return here

  if (pick === "everything") return Level.cases.Everything.make({})

  return Option.match(currentSlice(state), {
    onNone: (): Level => Level.cases.Everything.make({}),
    onSome: (slice): Level => Level.cases.OneGroup.make({ group: slice.node })
  })
}

const levelPicked = Effect.fn("Commands.levelPicked")(function* (pick: LevelPick) {
  const live = yield* Live
  const state = yield* live.state.get
  yield* live.commands.timelineLevelSet(levelOf(state, pick))
})

export const pickTimelineLevel = define("timeline.level-pick", Schema.Struct({ pick: LevelPick }), ({ pick }) =>
  levelPicked(pick)
)

export const showDecisions = define("timeline.decisions", Schema.Struct({ shown: Schema.Boolean }), ({ shown }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.timelineDecisionsShown(shown))
)

export const toggleTimelineMark = define("timeline.mark-filter", Schema.Struct({ mark: Schema.String }), ({ mark }) =>
  Effect.flatMap(Effect.service(Live), (live) => live.commands.timelineMarkToggled(mark))
)

export const markEvent = define(
  "timeline.mark",
  Schema.Struct({ event: EventId, kind: EventKind, mark: Mark }),
  Effect.fn("Commands.markEvent")(function* (request) {
    const outbox = yield* OutboxSender
    const id = yield* generateId(MarkId).pipe(Effect.provide(SecureRandom.layerWebCrypto))
    yield* outbox.queue(UserAction.cases.MarkEvent.make({ payload: { ...request, id } }))
  })
)

export const toggleDevtools = define("devtools.toggle", Schema.Struct({}), () =>
  Effect.gen(function* () {
    const live = yield* Live
    const state = yield* live.state.get
    yield* live.commands.devtoolsShown(!state.viewer.devtools)
  })
)

export const answerQuestion = define("question.answer", AnswerQuestion.payloadSchema, (payload) =>
  queued(UserAction.cases.AnswerQuestion.make({ payload }))
)
