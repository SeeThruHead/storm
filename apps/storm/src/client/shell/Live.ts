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
import { DateTime, Option, Schema } from "effect"
import { Store } from "spar"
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
  prefix: Schema.Boolean,
  screen: ScreenName,
  pane: Schema.NullOr(TerminalId),
  shownTerminals: Schema.Array(NodeName),
  prompt: Schema.NullOr(Schema.String),
  timeline: Reading,
  inbox: InboxReading,
  performance: Schema.Boolean,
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
    prefix: false,
    screen: standard.name,
    pane: null,
    shownTerminals: [],
    prompt: null,
    timeline: everything,
    inbox: openTab,
    performance: false,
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

export class Live extends Store.Tag<Live>()("storm/client/Live", {
  state: LiveState,
  initialState,
  actions: {
    graphChanged: Store.action(Definition, (state: LiveState, graph: Definition): LiveState => ({
      ...arrivedAt(state, "graph"),
      graph
    })),
    mappingLoaded: Store.action(Mapping, (state: LiveState, mapping: Mapping): LiveState => ({ ...state, mapping })),
    processesLoaded: Store.action(Processes, (state: LiveState, processes: Processes): LiveState => ({
      ...state,
      processes
    })),
    statusChanged: Store.action(Status, (state: LiveState, status: Status): LiveState => ({
      ...state,
      statuses: { ...state.statuses, [status.agent]: status }
    })),
    messageSeen: Store.action(MessageSent, (state: LiveState, message: Sent): LiveState =>
      isWindowMessage(state, message)
        ? { ...state, messages: { ...state.messages, [messageKey(message)]: message } }
        : state
    ),
    signedIn: Store.action(Actor, (state: LiveState, me: Actor): LiveState => ({ ...state, me })),
    outboxIs: Store.action(Schema.Array(Pending), (state: LiveState, outbox: Outbox): LiveState => ({
      ...state,
      outbox
    })),
    messagesSent: Store.action(Schema.Array(MessageSent), (state: LiveState, sent: ReadonlyArray<Sent>): LiveState => ({
      ...state,
      messagesLoaded: true,
      messages: sent.reduce((seen, message) => ({ ...seen, [messageKey(message)]: message }), state.messages)
    })),
    screensLoaded: Store.action(Schema.Array(Screen), (state: LiveState, loaded: ReadonlyArray<Screen>): LiveState => ({
      ...state,
      screens: loaded
    })),
    slicePicked: Store.action(NodeName, (state: LiveState, slice: NodeName): LiveState =>
      viewing(state, { slice, agent: null, page: null, prompt: null })
    ),
    agentPicked: Store.action(Schema.NullOr(NodeName), (state: LiveState, agent: NodeName | null): LiveState =>
      viewing(state, { agent, page: null })
    ),
    pageOpened: Store.action(Schema.NullOr(Page), (state: LiveState, page: Page | null): LiveState =>
      viewing(state, { page })
    ),
    themeSet: Store.action(Theme, (state: LiveState, theme: Theme): LiveState => viewing(state, { theme })),
    performanceShown: Store.action(Schema.Boolean, (state: LiveState, performance: boolean): LiveState =>
      viewing(state, { performance })
    ),
    prefixSet: Store.action(Schema.Boolean, (state: LiveState, prefix: boolean): LiveState =>
      viewing(state, { prefix })
    ),
    promptPicked: Store.action(Schema.NullOr(Schema.String), (state: LiveState, prompt: string | null): LiveState =>
      viewing(state, { prompt })
    ),
    screenUsed: Store.action(ScreenName, (state: LiveState, screen: ScreenName): LiveState =>
      viewing(state, { screen })
    ),
    terminalsLoaded: Store.action(
      Schema.Array(Terminal),
      (state: LiveState, terminals: ReadonlyArray<Terminal>): LiveState => ({
        ...arrivedAt(state, "terminals"),
        terminals
      })
    ),
    panePicked: Store.action(Schema.NullOr(TerminalId), (state: LiveState, pane: TerminalId | null): LiveState =>
      viewing(state, { pane })
    ),
    terminalsShown: Store.action(NodeName, (state: LiveState, agent: NodeName): LiveState =>
      viewing(state, {
        shownTerminals: state.viewer.shownTerminals.includes(agent)
          ? state.viewer.shownTerminals.filter((shown) => shown !== agent)
          : [...state.viewer.shownTerminals, agent]
      })
    ),
    transcriptSeen: Store.action(Transcript, (state: LiveState, transcript: Transcript): LiveState => ({
      ...state,
      transcript
    })),
    factArrived: Store.action(Fact, (state: LiveState, fact: Fact): LiveState => ({
      ...state,
      feed: arrived(state.feed, fact, state.viewer.timeline.seen !== null),
      landedMarks: landed(state.landedMarks, fact)
    })),
    inboxLoaded: Store.action(Schema.Array(Item), (state: LiveState, inbox: ReadonlyArray<Item>): LiveState => ({
      ...state,
      inbox
    })),
    clockTicked: Store.action(Schema.DateTimeUtc, (state: LiveState, now: DateTime.Utc): LiveState => ({
      ...state,
      now
    })),
    inboxTabSet: Store.action(Tab, (state: LiveState, tab: Tab): LiveState =>
      inboxReading(state, { tab, selected: null })
    ),
    inboxGroupSet: Store.action(Schema.NullOr(NodeName), (state: LiveState, group: NodeName | null): LiveState =>
      inboxReading(state, { group, selected: null })
    ),
    inboxSelected: Store.action(
      Schema.NullOr(InboxItemId),
      (state: LiveState, selected: InboxItemId | null): LiveState => inboxReading(state, { selected })
    ),
    timelineKindToggled: Store.action(Category, (state: LiveState, kind: Category): LiveState =>
      reading(state, { kinds: toggled(state.viewer.timeline.kinds, kind) })
    ),
    timelineAgentSet: Store.action(Schema.NullOr(Schema.String), (state: LiveState, agent: string | null): LiveState =>
      reading(state, { agent })
    ),
    timelineLevelSet: Store.action(Level, (state: LiveState, level: Level): LiveState => reading(state, { level })),
    preferencesLoaded: Store.action(Preferences, (state: LiveState, preferences: Preferences): LiveState =>
      viewing(arrivedAt(state, "preferences"), {
        ...(preferences.theme === undefined ? {} : { theme: preferences.theme }),
        ...(preferences.motion === undefined ? {} : { motion: preferences.motion }),
        ...(preferences.performance === undefined ? {} : { performance: preferences.performance })
      })
    ),
    editorSet: Store.action(Editor, (state: LiveState, editor: Editor): LiveState => viewing(state, { editor })),
    timelineSinceSet: Store.action(Since, (state: LiveState, since: Since): LiveState =>
      reading(state, { since, from: Option.getOrNull(fromFor(since, state.now)) })
    ),
    timelinePaused: Store.action(Schema.Boolean, (state: LiveState, paused: boolean): LiveState =>
      paused ? reading(state, { seen: 0 }) : reading({ ...state, feed: caughtUp(state.feed) }, { seen: null })
    ),
    timelineDecisionsShown: Store.action(Schema.Boolean, (state: LiveState, shown: boolean): LiveState =>
      reading(state, shown ? { kinds: decisions.kinds, marks: decisions.marks } : { kinds: [], marks: null })
    ),
    timelineNoticed: Store.action(Schema.String, (state: LiveState, notice: string): LiveState =>
      reading(state, { notice })
    ),
    timelineMarkToggled: Store.action(Schema.String, (state: LiveState, mark: string): LiveState =>
      reading(state, { marks: toggled(state.viewer.timeline.marks ?? [], mark) })
    ),
    timelineCaughtUp: Store.action(Schema.Struct({}), (state: LiveState): LiveState => ({
      ...state,
      feed: caughtUp(state.feed)
    })),
    feedOpened: Store.action(FactFilter, (state: LiveState, filter: FactFilter): LiveState => ({
      ...state,
      feed: opened(filter)
    })),
    feedPaged: Store.action(Paged, (state: LiveState, { filter, page }: Paged): LiveState => ({
      ...state,
      feed: paged(state.feed, filter, page)
    })),
    feedOlderStopped: Store.action(Schema.Struct({}), (state: LiveState): LiveState => ({
      ...state,
      feed: stopped(state.feed)
    })),
    feedLoadingOlder: Store.action(Schema.Struct({}), (state: LiveState): LiveState => ({
      ...state,
      feed: loadingOlder(state.feed)
    })),
    pressQueued: Store.action(PressAt, (state: LiveState, press: PressAt): LiveState => ({
      ...state,
      presses: [...state.presses, { seq: state.pressed, key: press.key, at: press.at }],
      pressed: state.pressed + 1,
      refusedPress: null
    })),
    pressesTaken: Store.action(Taken, (state: LiveState, taken: Taken): LiveState => ({
      ...state,
      presses: state.presses.filter((press) => !taken.seqs.includes(press.seq)),
      refusedPress: taken.refused ?? state.refusedPress
    }))
  },
  selectors: {
    viewer: Store.selector(Viewer, (state: LiveState) => state.viewer)
  }
}) {}
