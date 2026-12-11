import { Avatar } from "@storm/design-system/components/Avatar.tsx"
import { SliceEntry, SliceNow, SliceRoll, SliceTop } from "@storm/design-system/components/SliceEntry.tsx"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Option, Schema } from "effect"
import { View } from "spar"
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

export const Sidebar = define({
  name: "storm/sidebar",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("Sidebar")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk

      return {
        entries: sdk.live.select(entries),
        current: sdk.live.select((state) => Option.getOrNull(Option.map(currentSlice(state), (slice) => slice.node))),
        onPick: (slice: NodeName) => sdk.commands.run(pickSlice, { slice })
      }
    },
    Effect.map(
      View.of((props) => (
        <div class="side">
          <div class="side-top">
            <span class="brand">Storm</span>
          </div>
          <nav class="slices" aria-label="Chats">
            {props.entries.map((entry) => (
              <SliceEntry
                key={`${entry.slice.node} ${entry.leader ?? ""}`}
                current={props.current === entry.slice.node}
                onSelect={props.onPick(entry.slice.node)}
              >
                <Avatar face={entryFace(entry.slice.node, entry.slice.display, entry.leader)} size={32} />
                <SliceTop name={entry.leader ?? entry.slice.display} />
                <SliceRoll state={rollState(entry)}>{rollLine(entry)}</SliceRoll>
                <SliceNow>{sizeLine(entry)}</SliceNow>
              </SliceEntry>
            ))}
          </nav>
        </div>
      ))
    )
  )
})
