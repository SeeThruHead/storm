import { FactUnrecorded } from "@storm/primitives/FactLog.ts"
import { ActionKey, EventId, MarkId } from "@storm/kernel/Ids.ts"
import * as Keyed from "@storm/framework/Keyed.ts"
import { Mark } from "@storm/kernel/Mark.ts"
import { EventKind, KindEntry, MarkRefused } from "./Events.ts"
import { EventMarked, MessageSent } from "./Flow.ts"
import { Identified } from "@storm/framework/Identity.ts"
import * as Action from "@storm/framework/Action.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Definition, Mapping, MappingUnsaved, Processes, Slice } from "./Definition.ts"
import { Edit, EditRefused } from "./Edit.ts"
import { Flow } from "./Flow.ts"
import { Message, WindowRefused } from "./NodeKind.ts"
import { Problem } from "./Structure.ts"
import { WaitingAt } from "./Waiting.ts"

export const GetGraph = Action.query("GetGraph", {
  description: "The graph as it is instantiated now: its nodes, their groups and the edges messages travel along.",
  payload: Schema.Void,
  success: Definition,
  error: Schema.Never
})

export const GetGraphMermaid = Action.query("GetGraphMermaid", {
  description:
    "The graph's wiring now as a Mermaid flowchart, left to right: each node by name, shaped by its kind, and each edge labelled with its kind. Paste it anywhere Mermaid renders.",
  payload: Schema.Void,
  success: Schema.String,
  error: Schema.Never
})

export const ListGraphProblems = Action.query("ListGraphProblems", {
  description:
    "What is wrong with the graph's structure now: an edge, container or owner that names a node that is not there, nodes that sit inside each other in a circle, and nodes nothing a person or a schedule starts can reach. Empty when the graph is sound.",
  payload: Schema.Void,
  success: Schema.Array(Problem),
  error: Schema.Never
})

export const WatchGraph = Action.stream("WatchGraph", {
  description: "The graph now, then again each time it is rewired.",
  payload: Schema.Void,
  success: Definition,
  error: Schema.Never
})

export const ListSlices = Action.query("ListSlices", {
  description: "Every slice with the process it runs and which side of the work and home boundary it is on.",
  payload: Schema.Void,
  success: Schema.Array(Slice),
  error: Schema.Never
})

export const GetMapping = Action.query("GetMapping", {
  description: "The mapping that places each graph node on the screen.",
  payload: Schema.Void,
  success: Mapping,
  error: Schema.Never
})

export const ListProcesses = Action.query("ListProcesses", {
  description: "The processes a slice can run, and the one a slice runs when it names none.",
  payload: Schema.Void,
  success: Processes,
  error: Schema.Never
})

export const ApplyEdit = Action.command("ApplyEdit", {
  description:
    "Rewire the graph: bring a node up or take it down, connect or cut an edge. The wiring is the permission.",
  payload: Schema.Struct({ edit: Edit }),
  success: Definition,
  error: EditRefused
})

export const ApplyEdits = Action.command("ApplyEdits", {
  description:
    "Make several graph edits as one: all of them or none. Undo sends the inverse of an edit this way, so a removed node comes back with its edges.",
  payload: Schema.Struct({ edits: Schema.NonEmptyArray(Edit) }),
  success: Definition,
  error: EditRefused
})

export const SetMapping = Action.command("SetMapping", {
  description: "Replace the mapping that places each graph node on the screen. It is kept across restarts.",
  payload: Schema.Struct({ mapping: Mapping }),
  success: Mapping,
  error: MappingUnsaved
})

export const WatchMapping = Action.stream("WatchMapping", {
  description: "The mapping now and each time it changes.",
  payload: Schema.Void,
  success: Mapping,
  error: Schema.Never
})

export const GetWaiting = Action.query("GetWaiting", {
  description:
    "What is waiting at a node: letters sent to it that it has not opened yet, and the items in it when it is a queue.",
  payload: Schema.Struct({ node: NodeName }),
  success: WaitingAt,
  error: Schema.Never
})

export const ListUnopened = Action.query("ListUnopened", {
  description:
    "Every message sent that its recipient has not opened yet, oldest first, so a page that loads while an agent is busy still shows what was sent to it.",
  payload: Schema.Void,
  success: Schema.Array(MessageSent),
  error: Schema.Never
})

export const ListRecentMessages = Action.query("ListRecentMessages", {
  description:
    "The most recent messages sent anywhere in the graph, in the order the log recorded them, with every unopened letter however old, so a page draws its chats in one pass and then follows WatchFlow.",
  payload: Schema.Void,
  success: Schema.Array(MessageSent),
  error: Schema.Never
})

export const WatchFlow = Action.stream("WatchFlow", {
  description:
    "What moves through the graph as it happens: messages along edges, items enqueued and taken, machine states, nodes up, asleep and down.",
  payload: Schema.Void,
  success: Flow,
  error: Schema.Never
})

export const SendFromWindow = Keyed.command("SendFromWindow", {
  description:
    "Send what someone typed in a window. It goes along every edge out of that window and nowhere else, one message per edge. Sent with a key, it is done at most once: the same key again answers with the first result.",
  payload: Schema.Struct({ window: NodeName, text: Schema.NonEmptyString, key: Schema.optionalKey(ActionKey) }),
  success: Schema.Array(Message),
  error: WindowRefused,
  keyedBy: "key"
})

export const GetTaxonomy = Action.query("GetTaxonomy", {
  description:
    "The kinds of event the graph knows: built in for the node kinds it holds, and its own shared and custom ones.",
  payload: Schema.Void,
  success: Schema.Array(KindEntry),
  error: Schema.Never
})

export const MarkEvent = Keyed.command("MarkEvent", {
  description:
    "Mark a recorded event with one of the marks its kind declares in the graph's taxonomy (a decision: fine, question or terrible), with an optional note. Marking again replaces the mark. A mark sent with an id is kept at most once: the same id again answers with the mark already made.",
  payload: Schema.Struct({
    event: EventId,
    kind: EventKind,
    mark: Mark,
    note: Schema.optionalKey(Schema.NonEmptyString),
    id: Schema.optionalKey(MarkId)
  }),
  success: EventMarked,
  error: Schema.Union([MarkRefused, FactUnrecorded]),
  keyedBy: "id"
})

export const GraphActions = Action.group(
  GetGraph,
  GetGraphMermaid,
  ListGraphProblems,
  WatchGraph,
  ListSlices,
  GetMapping,
  ListProcesses,
  ApplyEdit,
  ApplyEdits,
  SetMapping,
  WatchMapping,
  GetWaiting,
  ListUnopened,
  ListRecentMessages,
  WatchFlow,
  SendFromWindow,
  GetTaxonomy,
  MarkEvent
).middleware(Identified)
