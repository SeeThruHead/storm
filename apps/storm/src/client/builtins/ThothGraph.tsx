import { WatchFlow } from "@storm/graph/Actions.ts"
import * as Pulse from "@storm/graph/Pulse.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Queue, Schedule, Schema, Stream } from "effect"
import { Part, Reactive, View } from "spar"
import { mount, parseColor } from "thoth-flow"
import type { EdgeRenderer, FlowEdge, FlowHandle, FlowNode, NodeRenderer, RGBA } from "thoth-flow"
import { define, noEvents } from "../shell/Component.ts"
import { selectGraphNode } from "../shell/GraphCommands.ts"
import { Sdk } from "../shell/Sdk.ts"
import { benchMoving, forcedRenderer, shownGraph } from "./benchGraph.ts"
import { draw, nodeHeight, nodeWidth, travels } from "./graphLayout.ts"
import type { Drawing, Travel } from "./graphLayout.ts"

const NoOptions = Schema.Struct({})

const decodeViewport = Schema.decodeUnknownSync(
  Schema.Struct({ x: Schema.Finite, y: Schema.Finite, zoom: Schema.Finite })
)

type Tokens = {
  readonly raised: RGBA
  readonly border: RGBA
  readonly text: RGBA
  readonly accent: RGBA
  readonly done: RGBA
  readonly idle: RGBA
  readonly blocked: RGBA
}

const viewportListener =
  (handle: FlowHandle) =>
  (event: Event): void => {
    if (event instanceof CustomEvent) handle.setViewport(decodeViewport(event.detail))
  }

const tokenOf = (style: CSSStyleDeclaration, name: string): RGBA => parseColor(style.getPropertyValue(name).trim())

const tokensFrom = (element: HTMLElement): Tokens => {
  const style = getComputedStyle(element)
  return {
    raised: tokenOf(style, "--raised"),
    border: tokenOf(style, "--border"),
    text: tokenOf(style, "--text"),
    accent: tokenOf(style, "--accent"),
    done: tokenOf(style, "--done"),
    idle: tokenOf(style, "--idle"),
    blocked: tokenOf(style, "--blocked")
  }
}

const strokeFor = (tokens: Tokens, liveness: unknown): RGBA => {
  if (liveness === "up") return tokens.done
  if (liveness === "asleep") return tokens.idle
  if (liveness === "down") return tokens.blocked
  return tokens.border
}

const nodeRenderer = (tokens: Tokens): NodeRenderer => ({
  measure: () => ({ width: nodeWidth, height: nodeHeight }),
  draw: (node, painter, state) => {
    painter.rect(0, 0, nodeWidth, nodeHeight, {
      fill: tokens.raised,
      stroke: state.selected ? tokens.accent : strokeFor(tokens, node.data["liveness"]),
      strokeWidth: state.selected ? 2 : 1,
      radius: 6,
      ...(node.data["liveness"] === "asleep" ? { dash: 4 } : {})
    })
    painter.text(String(node.data["name"]), nodeWidth / 2, nodeHeight / 2, {
      font: { family: "system-ui, sans-serif", size: 13 },
      color: tokens.text,
      align: "center",
      maxWidth: nodeWidth - 12
    })
  },
  lodColor: () => tokens.raised,
  version: (node) => String(node.data["liveness"])
})

const edgeRenderer = (tokens: Tokens): EdgeRenderer => ({
  path: "straight",
  style: (edge) => ({
    color: edge.data?.["kind"] === "talks" ? tokens.accent : tokens.border,
    width: 1.5,
    ...(edge.data?.["moving"] === true
      ? { dash: { color: tokens.text, width: 3, length: 6, gap: 18, speed: 120 } }
      : {})
  })
})

const flowNodes = (drawing: Drawing): ReadonlyArray<FlowNode> =>
  drawing.nodes.map((node) => ({
    id: node.name,
    type: "storm",
    position: { x: node.at.x - nodeWidth / 2, y: node.at.y - nodeHeight / 2 },
    data: { name: node.name, liveness: node.liveness, state: node.state }
  }))

const movingKeys = (moving: ReadonlyArray<Travel>): ReadonlySet<string> =>
  new Set(moving.map((travel) => `${travel.from}>${travel.to}`))

const flowEdges = (drawing: Drawing, moving: ReadonlyArray<Travel>): ReadonlyArray<FlowEdge> => {
  const keys = movingKeys(moving)
  return drawing.edges.map((edge, index) => ({
    id: edge.key,
    source: edge.source,
    target: edge.target,
    type: "storm",
    label: edge.sent > 0 ? String(edge.sent) : undefined,
    data: { kind: edge.kind, moving: index < benchMoving || keys.has(`${edge.source}>${edge.target}`) }
  }))
}

export const ThothGraph = define({
  name: "storm/thoth-graph",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("ThothGraph")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk
      const flow = sdk.actions.call(WatchFlow, undefined).pipe(Stream.retry(Schedule.spaced("2 seconds")), Stream.orDie)
      const pulse = yield* Reactive.fromStream(
        Pulse.empty,
        Stream.scan(flow, () => Pulse.empty, Pulse.step)
      )
      const graph = sdk.live.select((state) => shownGraph(state.graph))
      const both = yield* Reactive.zip(graph, pulse)
      const drawing = Reactive.map(both, ([now, beat]) => draw(now, beat))
      const scene = yield* Reactive.zip(drawing, pulse)
      const shown = Reactive.map(scene, ([now, beat]) => ({
        nodes: flowNodes(now),
        edges: flowEdges(now, travels(now, beat))
      }))
      const host = yield* Part.host(
        "div",
        Effect.fnUntraced(function* (element: HTMLDivElement) {
          const tokens = tokensFrom(element)
          const picked = yield* Queue.unbounded<string>()
          const first = yield* shown.get
          const handle = yield* Effect.acquireRelease(
            Effect.sync(() =>
              mount(element, {
                nodes: first.nodes,
                edges: first.edges,
                nodeTypes: { storm: nodeRenderer(tokens) },
                edgeTypes: { default: edgeRenderer(tokens), storm: edgeRenderer(tokens) },
                fitView: true,
                renderer: forcedRenderer,
                nodesConnectable: false,
                deleteKeyCode: null,
                selectionMode: "internal",
                onNodeClick: (_event, node) => {
                  Queue.offerUnsafe(picked, node.id)
                },
                onFrame: (stats) => {
                  element.setAttribute("data-frame-ms", stats.frameMs.toFixed(2))
                  element.setAttribute("data-nodes", String(stats.totalNodes))
                  element.setAttribute("data-renderer", stats.renderer)
                }
              })
            ),
            (made) => Effect.sync(() => made.destroy())
          )

          const listener = viewportListener(handle)
          yield* Effect.acquireRelease(
            Effect.sync(() => element.addEventListener("thoth-viewport", listener)),
            () => Effect.sync(() => element.removeEventListener("thoth-viewport", listener))
          )
          yield* Queue.take(picked).pipe(
            Effect.flatMap((node) => sdk.commands.run(selectGraphNode, { node: NodeName.make(node) })),
            Effect.forever,
            Effect.forkScoped
          )
          yield* shown.changes.pipe(
            Stream.runForEach((next) => Effect.sync(() => handle.update({ nodes: next.nodes, edges: next.edges })))
          )
        })
      )

      return {
        host,
        names: Reactive.map(drawing, (now) => (now.nodes.length > 200 ? [] : now.nodes.map((node) => node.name)))
      }
    },
    Effect.map(
      View.of((props) => (
        <section class="live-graph thoth-graph" aria-label="Thoth graph">
          <div class="thoth-host" use={props.host} />
          <ul class="visually-hidden" aria-label="Nodes">
            {props.names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
      ))
    )
  )
})
