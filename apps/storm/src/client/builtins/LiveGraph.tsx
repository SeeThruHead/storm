import { WatchFlow } from "@storm/graph/Actions.ts"
import * as Pulse from "@storm/graph/Pulse.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { Reactive, View } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { selectGraphNode } from "../shell/GraphCommands.ts"
import { Sdk } from "../shell/Sdk.ts"
import { shownGraph } from "./benchGraph.ts"
import { draw, nodeHeight, nodeWidth, travels } from "./graphLayout.ts"
import type { Drawn } from "./graphLayout.ts"

const NoOptions = Schema.Struct({})

const middle = (edge: Drawn) => ({ x: (edge.from.x + edge.to.x) / 2, y: (edge.from.y + edge.to.y) / 2 })

export const LiveGraph = define({
  name: "storm/live-graph",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("LiveGraph")(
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
      const moving = yield* Reactive.zip(drawing, pulse)

      return {
        drawing,
        moving: Reactive.map(moving, ([now, beat]) => travels(now, beat)),
        onTheWay: Reactive.map(pulse, (beat) =>
          Object.entries(beat.travelling).map(([id, travel]) => ({ id, label: `${travel.from} to ${travel.to}` }))
        ),
        selected: sdk.live.select((state) => state.viewer.editor.selected ?? ""),
        onPick: (node: NodeName) => sdk.commands.run(selectGraphNode, { node })
      }
    },
    Effect.map(
      View.of((props) => (
        <section class="live-graph" aria-label="Live graph">
          <svg
            class="live-graph-canvas"
            viewBox={`0 0 ${props.drawing.width} ${props.drawing.height}`}
            width={props.drawing.width}
            height={props.drawing.height}
            aria-hidden="true"
          >
            {props.drawing.columns.map((column) => (
              <text key={column.name} class="graph-column" x={column.x} y={24} text-anchor="middle">
                {column.display}
              </text>
            ))}
            {props.drawing.edges.map((edge) => (
              <g key={edge.key} class={`graph-edge along-${edge.kind}`}>
                <line x1={edge.from.x} y1={edge.from.y} x2={edge.to.x} y2={edge.to.y} />
                <text class="edge-count" x={middle(edge).x} y={middle(edge).y} text-anchor="middle">
                  {String(edge.sent)}
                </text>
              </g>
            ))}
            {props.drawing.nodes.map((node) => (
              <g
                key={node.name}
                class={`graph-node kind-${node.kind} is-${node.liveness}`}
                data-node={node.name}
                data-selected={String(props.selected === node.name)}
                onClick={props.onPick(node.name)}
              >
                <rect
                  x={node.at.x - nodeWidth / 2}
                  y={node.at.y - nodeHeight / 2}
                  width={nodeWidth}
                  height={nodeHeight}
                  rx={6}
                />
                <text x={node.at.x} y={node.at.y} text-anchor="middle" dominant-baseline="middle">
                  {node.name}
                </text>
                <text class="machine-state" x={node.at.x} y={node.at.y + nodeHeight / 2 - 4} text-anchor="middle">
                  {node.state}
                </text>
                {node.lines.map((line) => (
                  <text
                    key={line.key}
                    class={line.held ? "queue-entry is-held" : "queue-entry"}
                    x={node.at.x - nodeWidth / 2 + 8}
                    y={line.y}
                  >
                    {line.text}
                  </text>
                ))}
              </g>
            ))}
            {props.moving.map((travel) => (
              <circle key={String(travel.key)} class="graph-pass" r={5} style={`offset-path: path('${travel.path}')`} />
            ))}
          </svg>
          <ol class="visually-hidden" aria-label="Messages moving">
            {props.moving.map((travel) => (
              <li key={String(travel.key)}>{`${travel.from} to ${travel.to}`}</li>
            ))}
          </ol>
          <ol class="visually-hidden" aria-label="Messages on the way">
            {props.onTheWay.map((travel) => (
              <li key={travel.id}>{travel.label}</li>
            ))}
          </ol>
          <ul class="visually-hidden" aria-label="Queues">
            {props.drawing.nodes
              .filter((node) => node.summary !== "")
              .map((node) => (
                <li key={node.name}>{`${node.name}: ${node.summary}`}</li>
              ))}
          </ul>
          <ul class="visually-hidden" aria-label="Machines">
            {props.drawing.nodes
              .filter((node) => node.state !== "")
              .map((node) => (
                <li key={node.name}>{`${node.name}: ${node.state}`}</li>
              ))}
          </ul>
        </section>
      ))
    )
  )
})
