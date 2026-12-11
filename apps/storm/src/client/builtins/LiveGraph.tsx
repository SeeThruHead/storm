import { WatchFlow } from "@storm/graph/Actions.ts"
import * as Pulse from "@storm/graph/Pulse.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { Reactive, View } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { selectGraphNode } from "../shell/GraphCommands.ts"
import { Sdk } from "../shell/Sdk.ts"
import { draw, nodeHeight, nodeWidth, travels } from "./graphLayout.ts"
import type { Drawing, Drawn, Placed } from "./graphLayout.ts"
import { looks, outlineOf, verbs } from "./graphKinds.ts"
import type { EdgeKind } from "@storm/graph/Definition.ts"

const NoOptions = Schema.Struct({})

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

      const graph = sdk.live.select((state) => state.graph)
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
        <section class="live-graph" aria-label="Live graph" tabIndex={0}>
          <svg
            class="live-graph-canvas"
            viewBox={viewBoxOf(props.drawing)}
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <defs>
              {edgeKinds.map((kind) => (
                <marker
                  key={kind}
                  id={`graph-arrow-${kind}`}
                  class={`graph-arrow along-${kind}`}
                  viewBox="0 0 10 10"
                  refX={9}
                  refY={5}
                  markerWidth={7}
                  markerHeight={7}
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" />
                </marker>
              ))}
            </defs>
            {props.drawing.columns.map((column) => (
              <text key={column.name} class="graph-column" x={column.x} y={24} text-anchor="middle">
                {column.display}
              </text>
            ))}
            {props.drawing.edges.map((edge) => (
              <g key={edge.key} class={`graph-edge along-${edge.kind}`}>
                <path
                  d={edge.forward}
                  marker-end={`url(#graph-arrow-${edge.kind})`}
                  marker-start={edge.kind === "talks" ? `url(#graph-arrow-${edge.kind})` : undefined}
                />
              </g>
            ))}
            {props.drawing.edges.map((edge) => (
              <g key={edge.key} class={`graph-edge-label along-${edge.kind}`}>
                <rect
                  x={edge.label.x - labelWidth(edge) / 2}
                  y={edge.label.y - 10}
                  width={labelWidth(edge)}
                  height={20}
                  rx={10}
                />
                <text
                  x={edge.label.x - countWidth(edge) / 2}
                  y={edge.label.y}
                  text-anchor="middle"
                  dominant-baseline="central"
                >
                  {verbs[edge.kind]}
                </text>
                {edge.sent > 0 ? (
                  <text
                    class="edge-count"
                    x={edge.label.x + labelWidth(edge) / 2 - 14}
                    y={edge.label.y}
                    text-anchor="middle"
                    dominant-baseline="central"
                  >
                    {String(edge.sent)}
                  </text>
                ) : null}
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
                {looks[node.kind].shape === "stack" ? <path class="graph-shape-behind" d={outlineAt(node, 8)} /> : null}
                {looks[node.kind].shape === "stack" ? <path class="graph-shape-behind" d={outlineAt(node, 4)} /> : null}
                <path class="graph-shape" d={outlineAt(node, 0)} />
                <g class="graph-icon" transform={`translate(${node.at.x - nodeWidth / 2 + 14} ${node.at.y - 12})`}>
                  {looks[node.kind].icon.map((stroke) => (
                    <path key={stroke} d={stroke} />
                  ))}
                </g>
                <circle
                  class="graph-live"
                  cx={node.at.x + nodeWidth / 2 - 12}
                  cy={node.at.y - nodeHeight / 2 + 12}
                  r={4}
                />
                <text class="graph-name" x={node.at.x - nodeWidth / 2 + 48} y={node.at.y - 5}>
                  {node.name}
                </text>
                <text class="graph-caption" x={node.at.x - nodeWidth / 2 + 48} y={node.at.y + 13}>
                  {looks[node.kind].caption}
                  <tspan class="machine-state">{node.state === "" ? "" : ` · ${node.state}`}</tspan>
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
              <circle key={String(travel.key)} class="graph-pass" r={7} style={`offset-path: path('${travel.path}')`} />
            ))}
          </svg>
          <ul class="visually-hidden" aria-label="Nodes">
            {props.drawing.nodes.map((node) => (
              <li key={node.name}>{`${node.name}, ${looks[node.kind].caption}`}</li>
            ))}
          </ul>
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
