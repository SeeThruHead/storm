import { Definition, Mapping, Processes, empty } from "@storm/graph/Definition.ts"
import { NodeName, TerminalId } from "@storm/kernel/Ids.ts"
import { Status } from "@storm/sessions/Session.ts"
import { Terminal } from "@storm/sessions/Terminal.ts"
import { Schema } from "effect"
import { Store } from "spar"
import { Screen, ScreenName } from "./Layout.ts"
import { standard, screens } from "./Screens.ts"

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
  shownTerminals: Schema.Array(NodeName)
})
export type Viewer = typeof Viewer.Type

export const LiveState = Schema.Struct({
  graph: Definition,
  mapping: Mapping,
  processes: Processes,
  statuses: Schema.Record(NodeName, Status),
  screens: Schema.Array(Screen),
  terminals: Schema.Array(Terminal),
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
  viewer: {
    slice: null,
    agent: null,
    page: null,
    theme: "dark",
    prefix: false,
    screen: standard.name,
    pane: null,
    shownTerminals: []
  }
}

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
    screensLoaded: Store.action(Schema.Array(Screen), (state: LiveState, loaded: ReadonlyArray<Screen>): LiveState => ({
      ...state,
      screens: loaded
    })),
    slicePicked: Store.action(NodeName, (state: LiveState, slice: NodeName): LiveState =>
      viewing(state, { slice, agent: null, page: null })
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
