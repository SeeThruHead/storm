import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import { SliceEntry, SliceNow, SliceRoll, SliceTop } from "@storm/design-system/components/SliceEntry.tsx"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Option, Schema } from "effect"
import { For, Reactive, compose, withEffectProps, withProps } from "spar"
import { sliceFace } from "../faces.ts"
import { pickSlice } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { currentSlice, entries } from "../shell/Derive.ts"
import type { Entry } from "../shell/Derive.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const rollState = (entry: Entry) => {
  if (entry.unreachable > 0) return "unreachable" as const
  if (entry.running > 0) return "working" as const
  return "asleep" as const
}

const rollLine = (entry: Entry): string =>
  entry.unreachable > 0 ? `${entry.running} running, ${entry.unreachable} unreachable` : `${entry.running} running`

const sizeLine = (entry: Entry): string => `${entry.members.length} ${entry.members.length === 1 ? "agent" : "agents"}`

export const Sidebar = define({
  name: "storm/sidebar",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        return {
          entries: sdk.live.select(entries),
          current: sdk.live.select((state) => Option.getOrNull(Option.map(currentSlice(state), (slice) => slice.node))),
          onPick: (slice: string) => sdk.commands.run(pickSlice, { slice: NodeName.make(slice) })
        }
      })
    )
  )((props) => (
    <div class="side">
      <div class="side-top">
        <span class="brand">Storm</span>
      </div>
      <nav class="slices" aria-label="Slices">
        <For each={props.entries} by={(entry) => entry.slice.node}>
          {(entry, node) => (
            <SliceEntry current={Reactive.map(props.current, (now) => now === node)} onSelect={props.onPick(node)}>
              <Avatar face={sliceFace(node)} size={32} />
              <SliceTop name={Reactive.map(entry, (now) => now.slice.display)} />
              <SliceRoll state={Reactive.map(entry, rollState)}>{Reactive.map(entry, rollLine)}</SliceRoll>
              <SliceNow>{Reactive.map(entry, sizeLine)}</SliceNow>
            </SliceEntry>
          )}
        </For>
      </nav>
    </div>
  ))
})
