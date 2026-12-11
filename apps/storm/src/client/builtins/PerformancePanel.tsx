import * as Figures from "@storm/framework/Figures.ts"
import type { Figure } from "@storm/framework/Figures.ts"
import { WatchPerformance } from "@storm/framework/PerformanceActions.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { Reactive, View } from "spar"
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

export const PerformancePanel = define({
  name: "storm/performance",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("PerformancePanel")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk

      const server = yield* Reactive.fromStream(
        none,
        sdk.actions.call(WatchPerformance, undefined).pipe(Stream.retry(Schedule.spaced("2 seconds")), Stream.orDie)
      )

      const screen = yield* Reactive.fromStream(none, frameFigures)
      const both = yield* Reactive.zip(screen, server)

      return { figures: Reactive.map(both, ([own, measured]) => [...own, ...measured]) }
    },
    Effect.map(
      View.of((props) => (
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
              {props.figures.map((figure) => (
                <tr
                  key={`${figure.kind}:${figure.name}`}
                  aria-label={`${kindNames[figure.kind]} ${figure.name}`}
                  data-over={String(Figures.isOver(figure))}
                >
                  <th scope="row">{`${kindNames[figure.kind]} ${figure.name}`}</th>
                  <td>{ms(figure.p50)}</td>
                  <td>{ms(figure.p95)}</td>
                  <td>{ms(Figures.budgets[figure.kind])}</td>
                  <td>{verdict(figure)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </aside>
      ))
    )
  )
})
