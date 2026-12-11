import { Effect, Schema } from "effect"
import { View } from "spar"
import { openPage } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { Page } from "../shell/Live.ts"
import { unread } from "../shell/InboxRows.ts"
import { Sdk } from "../shell/Sdk.ts"
import { inboxFeed } from "./Inbox.tsx"

const NoOptions = Schema.Struct({})

const pages: ReadonlyArray<{ readonly page: Page; readonly label: string; readonly keys: string }> = [
  { page: "inbox", label: "Inbox", keys: "^a I" },
  { page: "timeline", label: "Timeline", keys: "^a E" },
  { page: "graph", label: "Graph", keys: "^a G" },
  { page: "settings", label: "Settings", keys: "^a ," },
  { page: "search", label: "Search", keys: "^a /" }
]

export const Pages = define({
  name: "storm/pages",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("Pages")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk
      yield* Effect.forkScoped(inboxFeed)

      return {
        open: sdk.live.select((state) => state.viewer.page),
        unread: sdk.live.select((state) => unread(state.now, state.inbox)),
        onOpen: (page: Page) => sdk.commands.run(openPage, { page })
      }
    },
    Effect.map(
      View.of((props) => (
        <nav class="side-nav" aria-label="Pages">
          {pages.map((entry) => (
            <button
              key={entry.page}
              type="button"
              class="nav-btn"
              aria-current={String(props.open === entry.page)}
              onClick={props.onOpen(entry.page)}
            >
              <span>{entry.label}</span>
              {entry.page === "inbox" && props.unread > 0 ? (
                <span class="nav-count">{`${props.unread} unread`}</span>
              ) : null}
              <kbd>{entry.keys}</kbd>
            </button>
          ))}
        </nav>
      ))
    )
  )
})
