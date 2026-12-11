import { WatchFlow } from "@storm/graph/Actions.ts"
import * as Pulse from "@storm/graph/Pulse.ts"
import type { EdgeKind } from "@storm/graph/Definition.ts"
import { flag } from "@storm/design-system/aria.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Placed as PlacedProps, register } from "../shell/Component.ts"
import { selectGraphNode } from "../shell/GraphCommands.ts"
import { LiveRead } from "../shell/Live.ts"
import { AskedFields, asked, ran } from "../shell/Run.ts"
import { StormApi } from "../shell/StormApi.ts"
import { draw, nodeHeight, nodeWidth, travels } from "./graphLayout.ts"
import type { Drawing, Drawn, Placed } from "./graphLayout.ts"
import { looks, outlineOf, verbs } from "./graphKinds.ts"

const Message = UiSchema.TaggedEnum({ Pulsed: { pulse: Pulse.Pulse }, Asked: AskedFields })

type Message = typeof Message.Type

type H = Html.H<Message>

const edgeKinds: ReadonlyArray<EdgeKind> = ["talks", "spawns", "takes", "opens", "wakes", "reports"]

const countWidth = (edge: Drawn): number => (edge.sent > 0 ? 20 : 0)

const labelWidth = (edge: Drawn): number => verbs[edge.kind].length * 7 + 20 + countWidth(edge)

const margin = 24

export const viewBoxOf = (drawing: Drawing): string => {
  const lefts = drawing.edges.map((edge) => edge.label.x - labelWidth(edge) / 2)
  const rights = drawing.edges.map((edge) => edge.label.x + labelWidth(edge) / 2)
  const left = Math.min(0, ...lefts) - margin
  const right = Math.max(drawing.width, ...rights) + margin

  return `${left} ${-margin} ${right - left} ${drawing.height + 2 * margin}`
}

const outlineAt = (node: Placed, behind: number): string =>
  outlineOf(
    looks[node.kind].shape,
    node.at.x - nodeWidth / 2 + behind,
    node.at.y - nodeHeight / 2 - behind,
    nodeWidth,
    nodeHeight
  )

const pulses = Subscription.make(
  "Pulses",
  Stream.unwrap(
    Effect.map(Effect.service(StormApi), (api) =>
      api.call(WatchFlow._tag, undefined).pipe(Stream.retry(Schedule.spaced("2 seconds")), Stream.orDie)
    )
  ).pipe(
    Stream.scan(() => Pulse.empty, Pulse.step),
    Stream.map((pulse): Message => Message.Pulsed({ pulse }))
  )
)

const at = (value: number): string => String(value)

const Arrow = (h: H, kind: EdgeKind) =>
  h.marker
    .key(kind)
    .attrs({
      id: `graph-arrow-${kind}`,
      class: `graph-arrow along-${kind}`,
      viewBox: "0 0 10 10",
      refX: "9",
      refY: "5",
      markerWidth: "7",
      markerHeight: "7",
      orient: "auto-start-reverse"
    })
    .children(h.path.attr("d", "M 0 0 L 10 5 L 0 10 z"))

const Edge = (h: H, edge: Drawn) =>
  h.g
    .key(edge.key)
    .class(`graph-edge along-${edge.kind}`)
    .children(
      h.path.attrs({
        d: edge.forward,
        "marker-end": `url(#graph-arrow-${edge.kind})`,
        "marker-start": edge.kind === "talks" ? `url(#graph-arrow-${edge.kind})` : undefined
      })
    )

const centred = { "text-anchor": "middle", "dominant-baseline": "central" }

const SentCount = (h: H, edge: Drawn) =>
  edge.sent > 0
    ? h.svgText
        .class("edge-count")
        .attrs({ ...centred, x: at(edge.label.x + labelWidth(edge) / 2 - 14), y: at(edge.label.y) })
        .children(String(edge.sent))
    : null

const EdgeLabel = (h: H, edge: Drawn) =>
  h.g
    .key(edge.key)
    .class(`graph-edge-label along-${edge.kind}`)
    .children(
      h.rect.attrs({
        x: at(edge.label.x - labelWidth(edge) / 2),
        y: at(edge.label.y - 10),
        width: at(labelWidth(edge)),
        height: "20",
        rx: "10"
      }),
      h.svgText
        .attrs({ ...centred, x: at(edge.label.x - countWidth(edge) / 2), y: at(edge.label.y) })
        .children(verbs[edge.kind]),
      SentCount(h, edge)
    )

const behindShapes = (h: H, node: Placed) =>
  looks[node.kind].shape === "stack"
    ? [8, 4].map((behind) => h.path.key(String(behind)).class("graph-shape-behind").attr("d", outlineAt(node, behind)))
    : []

const QueueLine = (h: H, { node, line }: { readonly node: Placed; readonly line: Placed["lines"][number] }) =>
  h.svgText
    .key(line.key)
    .class(line.held ? "queue-entry is-held" : "queue-entry")
    .attrs({ x: at(node.at.x - nodeWidth / 2 + 8), y: at(line.y) })
    .children(line.text)

const left = (node: Placed): number => node.at.x - nodeWidth / 2

const NodeShape = (h: H, { node, selected }: { readonly node: Placed; readonly selected: string }) =>
  h.g
    .key(node.name)
    .class(`graph-node kind-${node.kind} is-${node.liveness}`)
    .attrs({ "data-node": node.name, "data-selected": flag(selected === node.name) })
    .on("click", Message.Asked(asked(selectGraphNode, { node: node.name })))
    .children(
      behindShapes(h, node),
      h.path.class("graph-shape").attr("d", outlineAt(node, 0)),
      h.g
        .class("graph-icon")
        .attr("transform", `translate(${left(node) + 14} ${node.at.y - 12})`)
        .children(looks[node.kind].icon.map((stroke) => h.path.key(stroke).attr("d", stroke))),
      h.circle
        .class("graph-live")
        .attrs({ cx: at(node.at.x + nodeWidth / 2 - 12), cy: at(node.at.y - nodeHeight / 2 + 12), r: "4" }),
      h.svgText
        .class("graph-name")
        .attrs({ x: at(left(node) + 48), y: at(node.at.y - 5) })
        .children(node.name),
      h.svgText
        .class("graph-caption")
        .attrs({ x: at(left(node) + 48), y: at(node.at.y + 13) })
        .children(
          looks[node.kind].caption,
          h.tspan.class("machine-state").children(node.state === "" ? "" : ` · ${node.state}`)
        ),
      node.lines.map((line) => QueueLine(h, { node, line }))
    )

type Moving = ReturnType<typeof travels>[number]

const Canvas = (
  h: H,
  {
    drawing,
    moving,
    selected
  }: { readonly drawing: Drawing; readonly moving: ReadonlyArray<Moving>; readonly selected: string }
) =>
  h.svg
    .class("live-graph-canvas")
    .attrs({ viewBox: viewBoxOf(drawing), preserveAspectRatio: "xMidYMid meet", "aria-hidden": "true" })
    .children(
      h.defs.children(edgeKinds.map((kind) => Arrow(h, kind))),
      drawing.columns.map((column) =>
        h.svgText
          .key(column.name)
          .class("graph-column")
          .attrs({ x: at(column.x), y: "24", "text-anchor": "middle" })
          .children(column.display)
      ),
      drawing.edges.map((edge) => Edge(h, edge)),
      drawing.edges.map((edge) => EdgeLabel(h, edge)),
      drawing.nodes.map((node) => NodeShape(h, { node, selected })),
      moving.map((travel) =>
        h.circle
          .key(String(travel.key))
          .class("graph-pass")
          .attr("r", "7")
          .style({ offsetPath: `path('${travel.path}')` })
      )
    )

const spoken = (
  h: H,
  { label, items }: { readonly label: string; readonly items: ReadonlyArray<readonly [string, string]> }
) =>
  h.ul
    .class("visually-hidden")
    .attr("aria-label", label)
    .children(items.map(([key, text]) => h.li.key(key).children(text)))

const spokenInOrder = (
  h: H,
  { label, items }: { readonly label: string; readonly items: ReadonlyArray<readonly [string, string]> }
) =>
  h.ol
    .class("visually-hidden")
    .attr("aria-label", label)
    .children(items.map(([key, text]) => h.li.key(key).children(text)))

const Spoken = (
  h: H,
  {
    drawing,
    moving,
    pulse
  }: { readonly drawing: Drawing; readonly moving: ReadonlyArray<Moving>; readonly pulse: Pulse.Pulse }
) => [
  spoken(h, {
    label: "Nodes",
    items: drawing.nodes.map((node) => [node.name, `${node.name}, ${looks[node.kind].caption}`])
  }),
  spokenInOrder(h, {
    label: "Messages moving",
    items: moving.map((travel) => [String(travel.key), `${travel.from} to ${travel.to}`])
  }),
  spokenInOrder(h, {
    label: "Messages on the way",
    items: Object.entries(pulse.travelling).map(([id, travel]) => [id, `${travel.from} to ${travel.to}`])
  }),
  spoken(h, {
    label: "Queues",
    items: drawing.nodes
      .filter((node) => node.summary !== "")
      .map((node) => [node.name, `${node.name}: ${node.summary}`])
  }),
  spoken(h, {
    label: "Machines",
    items: drawing.nodes.filter((node) => node.state !== "").map((node) => [node.name, `${node.name}: ${node.state}`])
  })
]

export const LiveGraph = Html.component({
  name: "LiveGraph",
  props: PlacedProps,
  model: Schema.Struct({ pulse: Pulse.Pulse }),
  message: Message,
  reads: { live: LiveRead }
}).make({
  init: () => ({ pulse: Pulse.empty }),
  update: {
    Pulsed: ($, { pulse }) => $.evolve({ pulse }),
    Asked: ($, request) => $.run(ran(request))
  },
  subscriptions: () => [pulses],
  view: (h, { pulse }) => {
    const drawing = draw(h.reads.live.graph, pulse)
    const moving = travels(drawing, pulse)

    return h.section
      .class("live-graph")
      .attrs({ "aria-label": "Live graph", tabindex: "0" })
      .children(
        Canvas(h, { drawing, moving, selected: h.reads.live.viewer.editor.selected ?? "" }),
        Spoken(h, { drawing, moving, pulse })
      )
  }
})

export const liveGraph = register("storm/live-graph", LiveGraph)
