import * as Figures from "@storm/framework/Figures.ts"
import { Figure } from "@storm/framework/Figures.ts"
import { WatchPerformance } from "@storm/framework/PerformanceActions.ts"
import { Effect, Schedule, Schema, Stream } from "effect"
import { Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Placed, register } from "../shell/Component.ts"
import { frameFigures } from "../shell/Frames.ts"
import { StormApi } from "../shell/StormApi.ts"

const FigureList = Schema.Array(Figure)

const none: ReadonlyArray<Figure> = []

const kindNames: Readonly<Record<Figures.MeasureKind, string>> = {
  rpc: "Server call",
  hop: "Message wait",
  turn: "Agent turn",
  frame: "Frame"
}

const ms = (millis: number): string => `${Math.round(millis)} ms`

const verdict = (figure: Figure): string => (Figures.isOver(figure) ? "over budget" : "within budget")

const Message = UiSchema.TaggedEnum({
  ScreenMeasured: { figures: FigureList },
  ServerMeasured: { figures: FigureList }
})

type Message = typeof Message.Type

const serverFigures = Subscription.make(
  "ServerFigures",
  Stream.unwrap(
    Effect.map(Effect.service(StormApi), (api) =>
      api.call(WatchPerformance._tag, undefined).pipe(Stream.retry(Schedule.spaced("2 seconds")), Stream.orDie)
    )
  ).pipe(Stream.map((figures): Message => Message.ServerMeasured({ figures })))
)

const screenFigures = Subscription.make(
  "ScreenFigures",
  frameFigures.pipe(Stream.map((figures): Message => Message.ScreenMeasured({ figures })))
)

const shownName = (figure: Figure): string => `${kindNames[figure.kind]} ${figure.name}`

const FigureRow = (h: Html.H<Message>, figure: Figure) =>
  h.tr
    .key(`${figure.kind}:${figure.name}`)
    .attrs({ "aria-label": shownName(figure), "data-over": String(Figures.isOver(figure)) })
    .children(
      h.th.attr("scope", "row").children(shownName(figure)),
      h.td.children(ms(figure.p50)),
      h.td.children(ms(figure.p95)),
      h.td.children(ms(Figures.budgets[figure.kind])),
      h.td.children(verdict(figure))
    )

const columns = ["What", "p50", "p95", "Budget", "Status"]

export const PerformancePanel = Html.component({
  name: "PerformancePanel",
  props: Placed,
  model: Schema.Struct({ screen: FigureList, server: FigureList }),
  message: Message
}).make({
  init: () => ({ screen: none, server: none }),
  update: {
    ScreenMeasured: ($, { figures }) => $.evolve({ screen: figures }),
    ServerMeasured: ($, { figures }) => $.evolve({ server: figures })
  },
  subscriptions: () => [screenFigures, serverFigures],
  view: (h, model) =>
    h.aside
      .class("performance")
      .attr("aria-label", "Performance")
      .children(
        h.h2.children("Performance"),
        h.table.children(
          h.thead.children(
            h.tr.children(columns.map((column) => h.th.key(column).attr("scope", "col").children(column)))
          ),
          h.tbody.children([...model.screen, ...model.server].map((figure) => FigureRow(h, figure)))
        )
      )
})

export const performancePanel = register("storm/performance", PerformancePanel)
