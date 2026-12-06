import { Definition, Mapping, Processes, empty } from "@storm/graph/Definition.ts"
import { MessageSent } from "@storm/graph/Flow.ts"
import { NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Status } from "@storm/sessions/Session.ts"
import { Terminal } from "@storm/sessions/Terminal.ts"
import { Schema } from "effect"
import { Store } from "spar"
import { Screen, ScreenName } from "./Layout.ts"
import { standard, screens } from "./Screens.ts"
import { Outgoing, messageKey } from "./Thread.ts"
import type { MessageSent as Sent } from "./Thread.ts"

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
  prompt: Schema.NullOr(Schema.String)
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
  outbox: Schema.Array(Outgoing),
  sent: Schema.Int,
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
  outbox: [],
  sent: 0,
  viewer: {
    slice: null,
    agent: null,
    page: null,
    theme: "dark",
    prefix: false,
    screen: standard.name,
    pane: null,
    shownTerminals: [],
    prompt: null
  }
}

export const Settled = Schema.Struct({ key: Schema.String, messages: Schema.Array(MessageSent) })
export type Settled = typeof Settled.Type

export const Failed = Schema.Struct({ key: Schema.String, reason: Schema.String })
export type Failed = typeof Failed.Type

const isWindow = (state: LiveState, node: NodeName): boolean => state.graph.nodes[node]?._tag === "Window"

const isWindowMessage = (state: LiveState, message: Sent): boolean =>
  isWindow(state, message.from) || isWindow(state, message.to)

const viewing = (state: LiveState, viewer: Partial<Viewer>): LiveState => ({
  ...state,
  viewer: { ...state.viewer, ...viewer }
})

export class Live extends Store.Tag<Live>()("storm/client/Live", {
  state: LiveState,
  initialState,
  actions: {
    graphChanged: Store.action(Definition, (state: LiveState, graph: Definition): LiveState => ({ ...state, graph })),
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
    sendQueued: Store.action(Outgoing, (state: LiveState, outgoing: Outgoing): LiveState => ({
      ...state,
      outbox: [...state.outbox.filter((queued) => queued.key !== outgoing.key), outgoing],
      sent: state.sent + 1
    })),
    sendSettled: Store.action(Settled, (state: LiveState, settled: Settled): LiveState => ({
      ...state,
      outbox: state.outbox.filter((queued) => queued.key !== settled.key),
      messages: settled.messages.reduce(
        (seen, message) => ({ ...seen, [messageKey(message)]: message }),
        state.messages
      )
    })),
    sendFailed: Store.action(Failed, (state: LiveState, failed: Failed): LiveState => ({
      ...state,
      outbox: state.outbox.map((queued) => (queued.key === failed.key ? { ...queued, failed: failed.reason } : queued))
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
      (state: LiveState, terminals: ReadonlyArray<Terminal>): LiveState => ({ ...state, terminals })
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
    )
  },
  selectors: {
    viewer: Store.selector(Viewer, (state: LiveState) => state.viewer)
  }
}) {}
