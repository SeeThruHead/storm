import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { flag } from "@storm/design-system/aria.ts"
import { openPage } from "../shell/Commands.ts"
import { Placed, register } from "../shell/Component.ts"
import { unread } from "../shell/InboxRows.ts"
import { LiveRead } from "../shell/Live.ts"
import type { Page } from "../shell/Live.ts"
import { Asking, ask, ran, whileShown } from "../shell/Run.ts"
import { inboxFeed } from "./Inbox.ts"

type PageEntry = { readonly page: Page; readonly label: string; readonly keys: string }

const pages: ReadonlyArray<PageEntry> = [
  { page: "inbox", label: "Inbox", keys: "^a I" },
  { page: "timeline", label: "Timeline", keys: "^a E" },
  { page: "graph", label: "Graph", keys: "^a G" },
  { page: "settings", label: "Settings", keys: "^a ," },
  { page: "search", label: "Search", keys: "^a /" }
]

const unreadCount = (h: Html.H<Asking>, entry: PageEntry, count: number) =>
  entry.page === "inbox" && count > 0 ? h.span.class("nav-count").children(`${count} unread`) : null

export const Pages = Html.component({
  name: "Pages",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  subscriptions: () => [whileShown("InboxFeed", inboxFeed)],
  view: (h) => {
    const open = h.reads.live.viewer.page
    const count = unread(h.reads.live.now, h.reads.live.inbox)

    return h.nav
      .class("side-nav")
      .attr("aria-label", "Pages")
      .children(
        pages.map((entry) =>
          h.button
            .key(entry.page)
            .attrs({ type: "button", class: "nav-btn", "aria-current": flag(open === entry.page) })
            .on("click", ask(openPage, { page: entry.page }))
            .children(h.span.children(entry.label), unreadCount(h, entry, count), h.kbd.children(entry.keys))
        )
      )
  }
})

export const pagesNav = register("storm/pages", Pages)
