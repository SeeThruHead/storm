import { Schema } from "effect"
import type { Html } from "effect/ui/html"

export const NextKey = Schema.Struct({ press: Schema.String, keys: Schema.String, label: Schema.String })

export type NextKey = typeof NextKey.Type

export const KeyGroup = Schema.Struct({ name: Schema.String, keys: Schema.Array(NextKey) })

export type KeyGroup = typeof KeyGroup.Type

const KeyColumn = <M>(
  h: Html.H<M>,
  { group, onKey }: { readonly group: KeyGroup; readonly onKey: (press: string) => M }
) =>
  h.section
    .key(group.name)
    .class("leader-col")
    .attr("aria-label", group.name)
    .children(
      h.h3.children(group.name),
      group.keys.map((key) =>
        h.button
          .key(key.press)
          .class("leader-row")
          .attr("type", "button")
          .on("click", onKey(key.press))
          .children(h.kbd.children(key.keys), h.span.children(key.label))
      )
    )

export const KeyPopup = <M>(
  h: Html.H<M>,
  props: { readonly prefix: string; readonly groups: ReadonlyArray<KeyGroup>; readonly onKey: (press: string) => M }
) =>
  h.div
    .class("leader")
    .attrs({ role: "dialog", "aria-label": `${props.prefix} keys` })
    .children(
      h.div
        .class("leader-top")
        .children(
          h.span.class("leader-tag").children(props.prefix),
          h.span.class("strong").children("then a key"),
          h.span.class("muted").children("Esc or any other key closes")
        ),
      h.div.class("leader-grid").children(props.groups.map((group) => KeyColumn(h, { group, onKey: props.onKey })))
    )
