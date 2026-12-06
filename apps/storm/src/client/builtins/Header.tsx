import { Effect, Option, Schema } from "effect"
import { compose, withEffectProps, withProps } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import { cards, currentSlice } from "../shell/Derive.ts"
import type { LiveState } from "../shell/Live.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const title = (state: LiveState): string =>
  Option.match(currentSlice(state), { onNone: () => "Storm", onSome: (slice) => slice.display })

const summary = (state: LiveState): string => {
  const all = cards(state)
  const running = all.filter((card) => card.state !== "asleep" && card.state !== "none" && card.state !== "unreachable")
  const process = Option.match(currentSlice(state), {
    onNone: () => "",
    onSome: (slice) => `, ${slice.process.display}`
  })
  return `${running.length} running, ${all.length} ${all.length === 1 ? "agent" : "agents"}${process}`
}

export const Header = define({
  name: "storm/header",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        return { title: sdk.live.select(title), summary: sdk.live.select(summary) }
      })
    )
  )((props) => (
    <header class="head">
      <h1>{props.title}</h1>
      <span class="muted">{props.summary}</span>
    </header>
  ))
})
