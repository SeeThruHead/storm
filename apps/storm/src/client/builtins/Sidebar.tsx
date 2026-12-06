import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import { SliceEntry, SliceNow, SliceRoll, SliceTop } from "@storm/design-system/components/SliceEntry.tsx"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Option, Schema } from "effect"
import { For, Props, Reactive, compose, withEffectProps, withProps } from "spar"
import { entryFace } from "../faces.ts"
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

const keyMark = "\u0000"

const entryKey = (entry: Entry): string => `${entry.slice.node}${keyMark}${entry.leader ?? ""}`

const nodeOf = (key: string): string => key.split(keyMark)[0] ?? key

const EntryAvatar = compose(
  withProps({ entry: Props.Reactive(Schema.Any) }),
  withEffectProps(
    Effect.fnUntraced(function* (props: { readonly entry: Reactive.Reactive<Entry> }) {
      const first = yield* props.entry.get
      return { face: entryFace(first.slice.node, first.slice.display, first.leader) }
    })
  )
)((props) => <Avatar face={props.face} size={32} />)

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
      <nav class="slices" aria-label="Chats">
        <For each={props.entries} by={entryKey}>
          {(entry, key) => (
            <SliceEntry
              current={Reactive.map(props.current, (now) => now === nodeOf(key))}
              onSelect={props.onPick(nodeOf(key))}
            >
              <EntryAvatar entry={entry} />
              <SliceTop name={Reactive.map(entry, (now) => now.leader ?? now.slice.display)} />
              <SliceRoll state={Reactive.map(entry, rollState)}>{Reactive.map(entry, rollLine)}</SliceRoll>
              <SliceNow>{Reactive.map(entry, sizeLine)}</SliceNow>
            </SliceEntry>
          )}
        </For>
      </nav>
    </div>
  ))
})
