import { WatchFlow } from "@storm/graph/Actions.ts"
import * as Pulse from "@storm/graph/Pulse.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { For, Reactive, compose, withEffectProps, withProps } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { Sdk } from "../shell/Sdk.ts"
import { selectGraphNode } from "../shell/GraphCommands.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { draw, nodeHeight, nodeWidth, travels } from "./graphLayout.ts"
import type { Column, Drawn, Line, Placed, Travel } from "./graphLayout.ts"

const NoOptions = Schema.Struct({})

const middle = (edge: Drawn) => ({ x: (edge.from.x + edge.to.x) / 2, y: (edge.from.y + edge.to.y) / 2 })

export const LiveGraph = define({
  name: "storm/live-graph",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        const flow = sdk.actions
          .call(WatchFlow, undefined)
          .pipe(Stream.retry(Schedule.spaced("2 seconds")), Stream.orDie)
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
          selected: sdk.live.select((state) => state.viewer.editor.selected ?? ""),
          onPick: (name: string) => sdk.commands.run(selectGraphNode, { node: NodeName.make(name) })
        }
      })
    )
  )((props) => (
    <section class="live-graph" aria-label="Live graph">
      <svg
        class="live-graph-canvas"
        viewBox={Reactive.map(props.drawing, (now) => `0 0 ${now.width} ${now.height}`)}
        width={Reactive.map(props.drawing, (now) => now.width)}
        height={Reactive.map(props.drawing, (now) => now.height)}
        aria-hidden="true"
      >
        <For each={Reactive.map(props.drawing, (now) => now.columns)} by={(column: Column) => column.name}>
          {(column) => (
            <text class="graph-column" x={Reactive.map(column, (now) => now.x)} y={24} text-anchor="middle">
              {Reactive.map(column, (now) => now.display)}
            </text>
          )}
        </For>
        <For each={Reactive.map(props.drawing, (now) => now.edges)} by={(edge: Drawn) => edge.key}>
          {(edge) => (
            <g class={Reactive.map(edge, (now) => `graph-edge along-${now.kind}`)}>
              <line
                x1={Reactive.map(edge, (now) => now.from.x)}
                y1={Reactive.map(edge, (now) => now.from.y)}
                x2={Reactive.map(edge, (now) => now.to.x)}
                y2={Reactive.map(edge, (now) => now.to.y)}
              />
              <text
                class="edge-count"
                x={Reactive.map(edge, (now) => middle(now).x)}
                y={Reactive.map(edge, (now) => middle(now).y)}
                text-anchor="middle"
              >
                {Reactive.map(edge, (now) => String(now.sent))}
              </text>
            </g>
          )}
        </For>
        <For each={Reactive.map(props.drawing, (now) => now.nodes)} by={(node: Placed) => node.name}>
          {(node, name) => (
            <g
              class={Reactive.map(node, (now) => `graph-node kind-${now.kind} is-${now.liveness}`)}
              data-node={Reactive.map(node, (now) => now.name)}
              data-selected={Reactive.map(props.selected, (picked) => String(picked === name))}
              onClick={props.onPick(name)}
            >
              <rect
                x={Reactive.map(node, (now) => now.at.x - nodeWidth / 2)}
                y={Reactive.map(node, (now) => now.at.y - nodeHeight / 2)}
                width={nodeWidth}
                height={nodeHeight}
                rx={6}
              />
              <text
                x={Reactive.map(node, (now) => now.at.x)}
                y={Reactive.map(node, (now) => now.at.y)}
                text-anchor="middle"
                dominant-baseline="middle"
              >
                {Reactive.map(node, (now) => now.name)}
              </text>
              <text
                class="machine-state"
                x={Reactive.map(node, (now) => now.at.x)}
                y={Reactive.map(node, (now) => now.at.y + nodeHeight / 2 - 4)}
                text-anchor="middle"
              >
                {Reactive.map(node, (now) => now.state)}
              </text>
              <For each={Reactive.map(node, (now) => now.lines)} by={(line: Line) => line.key}>
                {(line) => (
                  <text
                    class={Reactive.map(line, (now) => (now.held ? "queue-entry is-held" : "queue-entry"))}
                    x={Reactive.map(node, (now) => now.at.x - nodeWidth / 2 + 8)}
                    y={Reactive.map(line, (now) => now.y)}
                  >
                    {Reactive.map(line, (now) => now.text)}
                  </text>
                )}
              </For>
            </g>
          )}
        </For>
        <For each={props.moving} by={(travel: Travel) => String(travel.key)}>
          {(travel) => (
            <circle
              class="graph-pass"
              r={5}
              style={Reactive.map(travel, (now) => `offset-path: path('${now.path}')`)}
            />
          )}
        </For>
      </svg>
      <ol class="visually-hidden" aria-label="Messages moving">
        <For each={props.moving} by={(travel: Travel) => String(travel.key)}>
          {(travel) => <li>{Reactive.map(travel, (now) => `${now.from} to ${now.to}`)}</li>}
        </For>
      </ol>
      <ul class="visually-hidden" aria-label="Queues">
        <For
          each={Reactive.map(props.drawing, (now) => now.nodes.filter((node) => node.summary !== ""))}
          by={(node: Placed) => node.name}
        >
          {(node) => <li>{Reactive.map(node, (now) => `${now.name}: ${now.summary}`)}</li>}
        </For>
      </ul>
      <ul class="visually-hidden" aria-label="Machines">
        <For
          each={Reactive.map(props.drawing, (now) => now.nodes.filter((node) => node.state !== ""))}
          by={(node: Placed) => node.name}
        >
          {(node) => <li>{Reactive.map(node, (now) => `${now.name}: ${now.state}`)}</li>}
        </For>
      </ul>
    </section>
  ))
})
