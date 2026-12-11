import { Actor } from "@storm/kernel/Actor.ts"
import { Definition, Mapping, Node, Processes, empty } from "@storm/graph/Definition.ts"
import { MessageSent } from "@storm/graph/Flow.ts"
import { NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Status } from "@storm/sessions/Session.ts"
import { Terminal } from "@storm/sessions/Terminal.ts"
import { Fact, FactFilter } from "@storm/timeline/Fact.ts"
import { Page as FactsPage } from "@storm/timeline/Actions.ts"
import { MarkId } from "@storm/kernel/Ids.ts"
import { Motion, Preferences } from "@storm/identity/Preference.ts"
import { InboxItemId } from "@storm/kernel/Ids.ts"
import { Item, Tab } from "@storm/inbox/Item.ts"
import { Context, DateTime, Effect, Layer, Option, Schema, Stream } from "effect"
import { Atom, AtomRegistry } from "effect/reactivity"
import { UiAtom } from "effect/ui"
import { Screen, ScreenName } from "./Layout.ts"
import { standard, screens } from "./Screens.ts"
import { Editor, idle } from "./GraphEditing.ts"
import { InboxReading, openTab } from "./InboxRows.ts"
import { Pending } from "./Outbox.ts"
import type { Outbox } from "./Outbox.ts"
import { Transcript, messageKey, noTranscript } from "./Thread.ts"
import type { MessageSent as Sent } from "./Thread.ts"
import { Category, Level, Reading, Since, decisions, everything, toggled } from "./TimelineRows.ts"
import { Feed, arrived, caughtUp, fromFor, loadingOlder, opened, paged, stopped } from "./TimelineFeed.ts"
import { Arrival, Press } from "./Presses.ts"

export const Page = Schema.Literals(["inbox", "timeline", "graph", "settings", "search"])

export type Page = typeof Page.Type

export const Theme = Schema.Literals(["dark", "light"])

export type Theme = typeof Theme.Type

export const Viewer = Schema.Struct({
  slice: Schema.NullOr(NodeName),
  agent: Schema.NullOr(NodeName),
  page: Schema.NullOr(Page),
  theme: Theme,
  screen: ScreenName,
  pane: Schema.NullOr(TerminalId),
  shownTerminals: Schema.Array(NodeName),
  prompt: Schema.NullOr(Schema.String),
  timeline: Reading,
  inbox: InboxReading,
  performance: Schema.Boolean,
  devtools: Schema.Boolean,
  motion: Motion,
  editor: Editor
})

export type Viewer = typeof Viewer.Type

export const LiveState = Schema.Struct({
  graph: Definition,
  mapping: Mapping,
  processes: Processes,
  statuses: Schema.Record(NodeName, Status),
  screens: Schema.Array(Screen),
  terminals: Schema.Array(Terminal),
  messages: Schema.Record(Schema.String, MessageSent),
  messagesLoaded: Schema.Boolean,
  outbox: Schema.Array(Pending),
  me: Schema.NullOr(Actor),
  feed: Feed,
  landedMarks: Schema.Array(MarkId),
  inbox: Schema.Array(Item),
  now: Schema.DateTimeUtc,
  transcript: Transcript,
  arrived: Schema.Array(Arrival),
  presses: Schema.Array(Press),
  pressed: Schema.Int,
  refusedPress: Schema.NullOr(Press),
  viewer: Viewer
})

export type LiveState = typeof LiveState.Type

const noMapping: Mapping = { name: "None yet", rules: [] }

const noProcesses: Processes = Schema.decodeSync(Processes)({ fallback: "none", known: {} })

export const initialState: LiveState = {
  graph: empty,
  mapping: noMapping,
  processes: noProcesses,
  statuses: {},
  screens,
  terminals: [],
  messages: {},
  messagesLoaded: false,
  outbox: [],
  me: null,
  feed: opened({}),
  landedMarks: [],
  inbox: [],
  now: DateTime.makeUnsafe(0),
  transcript: noTranscript,
  arrived: [],
  presses: [],
  pressed: 0,
  refusedPress: null,
  viewer: {
    slice: null,
    agent: null,
    page: null,
    theme: "dark",
    screen: standard.name,
    pane: null,
    shownTerminals: [],
    prompt: null,
    timeline: everything,
    inbox: openTab,
    performance: false,
    devtools: false,
    motion: "device",
    editor: idle
  }
}

const isWindow = (state: LiveState, node: NodeName): boolean =>
  Option.exists(Option.fromNullishOr(state.graph.nodes[node]), Node.isAnyOf(["Window"]))

const isWindowMessage = (state: LiveState, message: Sent): boolean =>
  isWindow(state, message.from) || isWindow(state, message.to)

const viewing = (state: LiveState, viewer: Partial<Viewer>): LiveState => ({
  ...state,
  viewer: { ...state.viewer, ...viewer }
})

const reading = (state: LiveState, changed: Partial<Reading>): LiveState =>
  viewing(state, { timeline: { ...state.viewer.timeline, ...changed } })

const arrivedAt = (state: LiveState, arrival: Arrival): LiveState =>
  state.arrived.includes(arrival) ? state : { ...state, arrived: [...state.arrived, arrival] }

export const PressAt = Schema.Struct({ key: Schema.String, at: Schema.DateTimeUtc })

export type PressAt = typeof PressAt.Type

export const Taken = Schema.Struct({ seqs: Schema.Array(Schema.Int), refused: Schema.NullOr(Press) })

export type Taken = typeof Taken.Type

const inboxReading = (state: LiveState, changed: Partial<InboxReading>): LiveState =>
  viewing(state, { inbox: { ...state.viewer.inbox, ...changed } })

export const Paged = Schema.Struct({ filter: FactFilter, page: FactsPage })

export type Paged = typeof Paged.Type

const landedKept = 50

const landed = (marks: ReadonlyArray<MarkId>, fact: Fact): ReadonlyArray<MarkId> =>
  fact.marked?.id === undefined ? marks : [...marks, fact.marked.id].slice(-landedKept)

export const liveState = Atom.make(initialState).pipe(Atom.keepAlive)

export const LiveRead = UiAtom.share(liveState, { name: "Live" })

type Change = (next: (state: LiveState) => LiveState) => Effect.Effect<void>

const commandsOf = (change: Change) => ({
  graphChanged: (graph: Definition) => change((state) => ({ ...arrivedAt(state, "graph"), graph })),
  mappingLoaded: (mapping: Mapping) => change((state) => ({ ...state, mapping })),
  processesLoaded: (processes: Processes) => change((state) => ({ ...state, processes })),
  statusChanged: (status: Status) =>
    change((state) => ({ ...state, statuses: { ...state.statuses, [status.agent]: status } })),
  messageSeen: (message: Sent) =>
    change((state) =>
      isWindowMessage(state, message)
        ? { ...state, messages: { ...state.messages, [messageKey(message)]: message } }
        : state
    ),
  signedIn: (me: Actor) => change((state) => ({ ...state, me })),
  outboxIs: (outbox: Outbox) => change((state) => ({ ...state, outbox })),
  messagesSent: (sent: ReadonlyArray<Sent>) =>
    change((state) => ({
      ...state,
      messagesLoaded: true,
      messages: sent.reduce((seen, message) => ({ ...seen, [messageKey(message)]: message }), state.messages)
    })),
  screensLoaded: (loaded: ReadonlyArray<Screen>) => change((state) => ({ ...state, screens: loaded })),
  slicePicked: (slice: NodeName) => change((state) => viewing(state, { slice, agent: null, page: null, prompt: null })),
  agentPicked: (agent: NodeName | null) => change((state) => viewing(state, { agent, page: null })),
  pageOpened: (page: Page | null) => change((state) => viewing(state, { page })),
  themeSet: (theme: Theme) => change((state) => viewing(state, { theme })),
  performanceShown: (performance: boolean) => change((state) => viewing(state, { performance })),
  devtoolsShown: (devtools: boolean) => change((state) => viewing(state, { devtools })),
  promptPicked: (prompt: string | null) => change((state) => viewing(state, { prompt })),
  screenUsed: (screen: ScreenName) => change((state) => viewing(state, { screen })),
  terminalsLoaded: (terminals: ReadonlyArray<Terminal>) =>
    change((state) => ({ ...arrivedAt(state, "terminals"), terminals })),
  panePicked: (pane: TerminalId | null) => change((state) => viewing(state, { pane })),
  terminalsShown: (agent: NodeName) =>
    change((state) =>
      viewing(state, {
        shownTerminals: state.viewer.shownTerminals.includes(agent)
          ? state.viewer.shownTerminals.filter((shown) => shown !== agent)
          : [...state.viewer.shownTerminals, agent]
      })
    ),
  transcriptSeen: (transcript: Transcript) => change((state) => ({ ...state, transcript })),
  factArrived: (fact: Fact) =>
    change((state) => ({
      ...state,
      feed: arrived(state.feed, fact, state.viewer.timeline.seen !== null),
      landedMarks: landed(state.landedMarks, fact)
    })),
  inboxLoaded: (inbox: ReadonlyArray<Item>) => change((state) => ({ ...state, inbox })),
  clockTicked: (now: DateTime.Utc) => change((state) => ({ ...state, now })),
  inboxTabSet: (tab: Tab) => change((state) => inboxReading(state, { tab, selected: null })),
  inboxGroupSet: (group: NodeName | null) => change((state) => inboxReading(state, { group, selected: null })),
  inboxSelected: (selected: InboxItemId | null) => change((state) => inboxReading(state, { selected })),
  timelineKindToggled: (kind: Category) =>
    change((state) => reading(state, { kinds: toggled(state.viewer.timeline.kinds, kind) })),
  timelineAgentSet: (agent: string | null) => change((state) => reading(state, { agent })),
  timelineLevelSet: (level: Level) => change((state) => reading(state, { level })),
  preferencesLoaded: (preferences: Preferences) =>
    change((state) =>
      viewing(arrivedAt(state, "preferences"), {
        ...(preferences.theme === undefined ? {} : { theme: preferences.theme }),
        ...(preferences.motion === undefined ? {} : { motion: preferences.motion }),
        ...(preferences.performance === undefined ? {} : { performance: preferences.performance })
      })
    ),
  editorSet: (editor: Editor) => change((state) => viewing(state, { editor })),
  timelineSinceSet: (since: Since) =>
    change((state) => reading(state, { since, from: Option.getOrNull(fromFor(since, state.now)) })),
  timelinePaused: (paused: boolean) =>
    change((state) =>
      paused ? reading(state, { seen: 0 }) : reading({ ...state, feed: caughtUp(state.feed) }, { seen: null })
    ),
  timelineDecisionsShown: (shown: boolean) =>
    change((state) =>
      reading(state, shown ? { kinds: decisions.kinds, marks: decisions.marks } : { kinds: [], marks: null })
    ),
  timelineNoticed: (notice: string) => change((state) => reading(state, { notice })),
  timelineMarkToggled: (mark: string) =>
    change((state) => reading(state, { marks: toggled(state.viewer.timeline.marks ?? [], mark) })),
  timelineCaughtUp: () => change((state) => ({ ...state, feed: caughtUp(state.feed) })),
  feedOpened: (filter: FactFilter) => change((state) => ({ ...state, feed: opened(filter) })),
  feedPaged: ({ filter, page }: Paged) => change((state) => ({ ...state, feed: paged(state.feed, filter, page) })),
  feedOlderStopped: () => change((state) => ({ ...state, feed: stopped(state.feed) })),
  feedLoadingOlder: () => change((state) => ({ ...state, feed: loadingOlder(state.feed) })),
  pressQueued: (press: PressAt) =>
    change((state) => ({
      ...state,
      presses: [...state.presses, { seq: state.pressed, key: press.key, at: press.at }],
      pressed: state.pressed + 1,
      refusedPress: null
    })),
  pressesTaken: (taken: Taken) =>
    change((state) => ({
      ...state,
      presses: state.presses.filter((press) => !taken.seqs.includes(press.seq)),
      refusedPress: taken.refused ?? state.refusedPress
    }))
})

export type LiveCommands = ReturnType<typeof commandsOf>

export class Live extends Context.Service<
  Live,
  {
    readonly state: {
      readonly get: Effect.Effect<LiveState>
      readonly changes: Stream.Stream<LiveState>
      readonly watch: <A>(select: (state: LiveState) => A) => Stream.Stream<A>
    }
    readonly commands: LiveCommands
  }
>()("storm/client/Live") {
  static readonly layer = Layer.effect(
    Live,
    Effect.gen(function* () {
      const registry = yield* AtomRegistry.AtomRegistry

      return Live.of({
        state: {
          get: Effect.sync(() => registry.get(liveState)),
          changes: AtomRegistry.toStream(registry, liveState).pipe(Stream.drop(1)),
          watch: (select) => AtomRegistry.toStream(registry, liveState).pipe(Stream.map(select), Stream.changes)
        },
        commands: commandsOf((next) => Effect.sync(() => registry.update(liveState, next)))
      })
    })
  )
}
