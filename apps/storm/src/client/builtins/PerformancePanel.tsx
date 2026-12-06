import * as Figures from "@storm/framework/Figures.ts"
import type { Figure } from "@storm/framework/Figures.ts"
import { WatchPerformance } from "@storm/framework/PerformanceActions.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { For, Reactive, compose, withEffectProps, withProps } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { frameFigures } from "../shell/Frames.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const none: ReadonlyArray<Figure> = []

const kindNames: Readonly<Record<Figures.MeasureKind, string>> = {
  rpc: "Server call",
  hop: "Message wait",
  turn: "Agent turn",
  frame: "Frame"
}

const ms = (millis: number): string => `${Math.round(millis)} ms`

const verdict = (figure: Figure): string => (Figures.isOver(figure) ? "over budget" : "within budget")

const keyOf = (figure: Figure): string => `${figure.kind}:${figure.name}`

export const PerformancePanel = define({
  name: "storm/performance",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        const server = yield* Reactive.fromStream(
          none,
          sdk.actions.call(WatchPerformance, undefined).pipe(Stream.retry(Schedule.spaced("2 seconds")), Stream.orDie)
        )
        const screen = yield* Reactive.fromStream(none, frameFigures)
        const both = yield* Reactive.zip(screen, server)

        return { figures: Reactive.map(both, ([own, measured]) => [...own, ...measured]) }
      })
    )
  )((props) => (
    <aside class="performance" aria-label="Performance">
      <h2>Performance</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">p50</th>
            <th scope="col">p95</th>
            <th scope="col">Budget</th>
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          <For each={props.figures} by={keyOf}>
            {(figure) => (
              <tr
                aria-label={Reactive.map(figure, (now) => `${kindNames[now.kind]} ${now.name}`)}
                data-over={Reactive.map(figure, (now) => String(Figures.isOver(now)))}
              >
                <th scope="row">{Reactive.map(figure, (now) => `${kindNames[now.kind]} ${now.name}`)}</th>
                <td>{Reactive.map(figure, (now) => ms(now.p50))}</td>
                <td>{Reactive.map(figure, (now) => ms(now.p95))}</td>
                <td>{Reactive.map(figure, (now) => ms(Figures.budgets[now.kind]))}</td>
                <td>{Reactive.map(figure, verdict)}</td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </aside>
  ))
})
