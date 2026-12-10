import { canReach } from "@storm/graph/Route.ts"
import { noTranscript, thread } from "./Thread.ts"
import type { ChatItem, Outgoing, Said, Transcript } from "./Thread.ts"
import { mine, stoppedReason } from "./Outbox.ts"
import type { Pending } from "./Outbox.ts"
import type { Definition, Mapping, Node, Slice } from "@storm/graph/Definition.ts"
import { slicesOf } from "@storm/graph/Definition.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import type { EntryId } from "@storm/kernel/Ids.ts"
import type { AgentState, Status } from "@storm/sessions/Session.ts"
import { isRunning } from "@storm/sessions/Session.ts"
import type { Terminal } from "@storm/sessions/Terminal.ts"
import { Option } from "effect"
import type { LiveState } from "./Live.ts"
import type { Screen } from "./Layout.ts"

type Rule = Mapping["rules"][number]

type Area = "sidebar" | "strip"

export type Card = {
  readonly node: NodeName
  readonly slice: NodeName
  readonly state: AgentState | "none"
  readonly note: string
  readonly terminals: number
}

export type Entry = {
  readonly slice: Slice
  readonly members: ReadonlyArray<NodeName>
  readonly running: number
  readonly unreachable: number
  readonly leader: NodeName | null
}

const parentOf = (graph: Definition, name: NodeName): Option.Option<NodeName> => {
  const node = graph.nodes[name]
  if (node === undefined) return Option.none()
  if (node._tag === "Human") return Option.none()
  return Option.fromNullishOr(node.in)
}

const ancestors = (graph: Definition, name: NodeName, seen: ReadonlyArray<NodeName> = []): ReadonlyArray<NodeName> =>
  Option.match(parentOf(graph, name), {
    onNone: () => seen,
    onSome: (parent) => (seen.includes(parent) ? seen : ancestors(graph, parent, [...seen, parent]))
  })

const levelOf = (node: Node | undefined): Option.Option<string> =>
  node !== undefined && node._tag === "Group" ? Option.some(node.level) : Option.none()

const isUnder = (graph: Definition, name: NodeName, level: string): boolean =>
  ancestors(graph, name).some((above) => Option.contains(levelOf(graph.nodes[above]), level))

const fits = (graph: Definition, name: NodeName, node: Node, rule: Rule): boolean => {
  if (rule.when.level !== undefined && !Option.contains(levelOf(node), rule.when.level)) return false
  if (rule.when.under !== undefined && !isUnder(graph, name, rule.when.under)) return false
  return rule.when.kind === undefined || rule.when.kind.includes(node._tag)
}

const placementIn = (state: LiveState, name: NodeName, area: Area) =>
  Option.flatMap(Option.fromNullishOr(state.graph.nodes[name]), (node) =>
    Option.flatMap(
      Option.fromNullishOr(
        state.mapping.rules.find((rule) => rule.place[area] !== undefined && fits(state.graph, name, node, rule))
      ),
      (rule) => Option.fromNullishOr(rule.place[area])
    )
  )

const placedAs = (state: LiveState, name: NodeName, area: Area, as: string): boolean =>
  Option.exists(placementIn(state, name, area), (placement) => placement.as === as)

const names = (graph: Definition): ReadonlyArray<NodeName> =>
  Object.keys(graph.nodes).map((name) => NodeName.make(name))

const inSlice = (state: LiveState, slice: NodeName) => (name: NodeName) => ancestors(state.graph, name).includes(slice)

const statusOf = (state: LiveState, name: NodeName): Option.Option<Status> => Option.fromNullishOr(state.statuses[name])

export const slices = (state: LiveState): ReadonlyArray<Slice> =>
  slicesOf(state.graph, state.processes).filter((slice) => placedAs(state, slice.node, "sidebar", "entry"))

export const currentSlice = (state: LiveState): Option.Option<Slice> => {
  const all = slices(state)
  return Option.orElse(Option.fromNullishOr(all.find((slice) => slice.node === state.viewer.slice)), () =>
    Option.fromNullishOr(all[0])
  )
}

export const entries = (state: LiveState): ReadonlyArray<Entry> =>
  slices(state).map((slice) => {
    const members = names(state.graph)
      .filter(inSlice(state, slice.node))
      .filter((name) => placedAs(state, name, "sidebar", "rollup"))
    const known = members.flatMap((name) => Option.toArray(statusOf(state, name)))
    return {
      slice,
      members,
      running: known.filter(isRunning).length,
      unreachable: known.filter((status) => status.state === "unreachable").length,
      leader: Option.getOrNull(leaderOf(state, slice))
    }
  })

const cardOf =
  (state: LiveState, slice: NodeName) =>
  (node: NodeName): Card =>
    Option.match(statusOf(state, node), {
      onNone: () => ({ node, slice, state: "none", note: "Not started", terminals: running(state, node).length }),
      onSome: (status) => ({
        node,
        slice,
        state: status.state,
        note: status.note,
        terminals: running(state, node).length
      })
    })

export const cards = (state: LiveState): ReadonlyArray<Card> =>
  Option.match(currentSlice(state), {
    onNone: () => [],
    onSome: (slice) =>
      names(state.graph)
        .filter(inSlice(state, slice.node))
        .filter((name) => placedAs(state, name, "strip", "card"))
        .map(cardOf(state, slice.node))
  })

export const currentScreen = (state: LiveState): Option.Option<Screen> =>
  Option.orElse(Option.fromNullishOr(state.screens.find((screen) => screen.name === state.viewer.screen)), () =>
    Option.fromNullishOr(state.screens[0])
  )

const roleOf = (node: Node | undefined): Option.Option<string> =>
  node !== undefined && (node._tag === "Agent" || node._tag === "Pool") ? Option.some(node.role) : Option.none()

const isWindowIn = (state: LiveState, slice: NodeName) => (name: NodeName) => {
  const node = state.graph.nodes[name]
  return node?._tag === "Window" && node.in === slice
}

const windowIn = (state: LiveState, slice: NodeName): Option.Option<NodeName> =>
  Option.fromNullishOr(names(state.graph).find(isWindowIn(state, slice)))

const wiredTo = (state: LiveState, slice: NodeName): Option.Option<NodeName> =>
  Option.flatMap(windowIn(state, slice), (window) =>
    Option.fromNullishOr(
      state.graph.edges.find((edge) => edge.kind === "talks" && edge.from === window && inSlice(state, slice)(edge.to))
    ).pipe(Option.map((edge) => edge.to))
  )

const byRole = (state: LiveState, slice: Slice): Option.Option<NodeName> =>
  Option.fromNullishOr(
    names(state.graph)
      .filter(inSlice(state, slice.node))
      .find((name) => Option.contains(roleOf(state.graph.nodes[name]), slice.process.chat))
  )

const leaderOf = (state: LiveState, slice: Slice): Option.Option<NodeName> =>
  Option.orElse(wiredTo(state, slice.node), () => byRole(state, slice))

export const chatAgent = (state: LiveState): Option.Option<NodeName> =>
  Option.orElse(Option.fromNullishOr(state.viewer.agent), () =>
    Option.flatMap(currentSlice(state), (slice) => leaderOf(state, slice))
  )

const running = (state: LiveState, owner: NodeName): ReadonlyArray<Terminal> =>
  state.terminals.filter((terminal) => terminal.owner === owner && terminal.state._tag === "Running")

export const windowOwner = (state: LiveState): Option.Option<NodeName> =>
  Option.fromNullishOr(names(state.graph).find((name) => state.graph.nodes[name]?._tag === "Human"))

const isShown = (state: LiveState, owner: NodeName): boolean =>
  Option.contains(windowOwner(state), owner) || state.viewer.shownTerminals.includes(owner)

export const panes = (state: LiveState): ReadonlyArray<Terminal> =>
  state.terminals.filter((terminal) => terminal.state._tag === "Running" && isShown(state, terminal.owner))

const workdirOf = (node: Node | undefined): Option.Option<string> =>
  node !== undefined && node._tag === "Agent" ? Option.fromNullishOr(node.workdir) : Option.none()

export const paneFolder = (state: LiveState): Option.Option<string> =>
  Option.flatMap(chatAgent(state), (agent) => workdirOf(state.graph.nodes[agent]))

export const closing = (state: LiveState): Option.Option<Terminal> =>
  Option.orElse(Option.fromNullishOr(panes(state).find((pane) => pane.id === state.viewer.pane)), () =>
    Option.fromNullishOr(panes(state).at(-1))
  )
export const windowOf = (state: LiveState): Option.Option<NodeName> =>
  Option.flatMap(currentSlice(state), (slice) => windowIn(state, slice.node))

export const isWired = (state: LiveState): boolean =>
  Option.match(Option.all([windowOf(state), chatAgent(state)]), {
    onNone: () => false,
    onSome: ([window, agent]) => canReach(state.graph, window, agent)
  })

export const composerHint = (state: LiveState): string =>
  Option.match(chatAgent(state), {
    onNone: () => "Message",
    onSome: (agent) =>
      isWired(state) ? `Message ${agent}` : `${agent} is not wired to your window, so you can read along but not send`
  })

const currentTranscript = (state: LiveState): Transcript =>
  state.transcript.agent !== null && Option.contains(chatAgent(state), state.transcript.agent)
    ? state.transcript
    : noTranscript

const isSendFrom =
  (window: NodeName) =>
  (item: Pending): boolean =>
    item.action._tag === "SendFromWindow" && item.action.payload.window === window

const outgoingOf = (item: Pending): ReadonlyArray<Outgoing> =>
  item.action._tag === "SendFromWindow"
    ? [
        {
          key: item.key,
          text: item.action.payload.text,
          failed: stoppedReason(item.state)
        }
      ]
    : []

const outgoingIn = (state: LiveState, window: NodeName): ReadonlyArray<Outgoing> =>
  state.me === null ? [] : mine(state.outbox, state.me).filter(isSendFrom(window)).flatMap(outgoingOf)

const transcriptLoaded = (state: LiveState): boolean =>
  Option.match(chatAgent(state), { onNone: () => true, onSome: (agent) => state.transcript.agent === agent })

const chatLoaded = (state: LiveState): boolean => state.messagesLoaded && transcriptLoaded(state)

const recordedIn = (state: LiveState) =>
  chatLoaded(state)
    ? { messages: Object.values(state.messages), transcript: currentTranscript(state) }
    : { messages: [], transcript: noTranscript }

export const chatItems = (state: LiveState): ReadonlyArray<ChatItem> =>
  Option.match(windowOf(state), {
    onNone: () => [],
    onSome: (window) => {
      const { messages, transcript } = recordedIn(state)
      return thread(window, messages, transcript, isWired(state) ? outgoingIn(state, window) : [])
    }
  })

export type Prompt = { readonly id: string; readonly label: string; readonly reply: string }

export const prompts = (state: LiveState): ReadonlyArray<Prompt> => {
  const items = chatItems(state)
  return items.flatMap((item, at) => {
    if (item._tag !== "Said" || !item.mine) return []
    const reply = items.slice(at + 1).find((later): later is Said => later._tag === "Said")
    return [{ id: item.key, label: item.text, reply: reply !== undefined && !reply.mine ? reply.text : "" }]
  })
}

export const promptKeys = (state: LiveState): ReadonlyArray<string> => prompts(state).map((prompt) => prompt.id)

export const chatSession = (state: LiveState): string | null => currentTranscript(state).session

const isAnswerTo =
  (question: EntryId) =>
  (item: Pending): boolean =>
    item.action._tag === "AnswerQuestion" && item.action.payload.question === question

export const answerRefusal =
  (question: EntryId) =>
  (state: LiveState): string => {
    const failed = state.outbox.find(isAnswerTo(question))?.state
    return failed === undefined ? "" : (stoppedReason(failed) ?? "")
  }
