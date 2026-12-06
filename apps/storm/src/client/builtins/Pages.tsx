import { Effect, Option, Schema } from "effect"
import { For, Reactive, compose, withEffectProps, withProps } from "spar"
import { openPage } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { Page } from "../shell/Live.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const pages: ReadonlyArray<{ readonly page: Page; readonly label: string; readonly keys: string }> = [
  { page: "inbox", label: "Inbox", keys: "^a I" },
  { page: "timeline", label: "Timeline", keys: "^a E" },
  { page: "graph", label: "Graph", keys: "^a G" },
  { page: "settings", label: "Settings", keys: "^a ," },
  { page: "search", label: "Search", keys: "^a /" }
]

const listed = Reactive.succeed(pages)

export const Pages = define({
  name: "storm/pages",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        return {
          open: sdk.live.select((state) => state.viewer.page),
          onOpen: (key: string) =>
            Option.match(Schema.decodeUnknownOption(Page)(key), {
              onNone: () => Effect.void,
              onSome: (page) => sdk.commands.run(openPage, { page })
            })
        }
      })
    )
  )((props) => (
    <nav class="side-nav" aria-label="Pages">
      <For each={listed} by={(entry) => entry.page}>
        {(entry, page) => (
          <button
            type="button"
            class="nav-btn"
            aria-current={Reactive.map(props.open, (open) => String(open === page))}
            onClick={props.onOpen(page)}
          >
            <span>{Reactive.map(entry, (now) => now.label)}</span>
            <kbd>{Reactive.map(entry, (now) => now.keys)}</kbd>
          </button>
        )}
      </For>
    </nav>
  ))
})
