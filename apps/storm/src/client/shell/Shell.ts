import { KeyPopup } from "@storm/design-system/components/KeyPopup.ts"
import { ThemeStyle } from "@storm/design-system/components/ThemeStyle.ts"
import { Option, Schema } from "effect"
import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand, HtmlSubscription } from "effect/ui/html"
import { placed } from "./Component.ts"
import { currentScreen } from "./Derive.ts"
import { bindings, isPrefix, keyGroups } from "./Keys.ts"
import { LiveRead } from "./Live.ts"
import { OutboxStatus } from "./OutboxStatus.ts"
import { pressKey } from "./PressQueue.ts"
import { waitingLine } from "./Presses.ts"
import { AskedFields, asked, ran } from "./Run.ts"

const groups = keyGroups(bindings)

const modifiers: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta"])

const Message = UiSchema.TaggedEnum({
  PrefixPressed: {},
  KeyPressed: { key: Schema.String },
  Asked: AskedFields
})

type Message = typeof Message.Type

const Model = Schema.Struct({ waiting: Schema.Boolean })

type Model = typeof Model.Type

const KeysLayer = Html.ref("KeysLayer", "div")

const pressed = (key: string): Message => Message.KeyPressed({ key })

const keyAfterPrefix = (model: Model, key: string): Message | undefined =>
  model.waiting && !modifiers.has(key) ? pressed(key) : undefined

const fromKeyboard = (model: Model) => (press: { readonly ctrl: boolean; readonly key: string }) =>
  isPrefix({ ctrlKey: press.ctrl, key: press.key }) ? Message.PrefixPressed() : keyAfterPrefix(model, press.key)

const KeysPopup = (h: Html.H<Message>, waiting: boolean) =>
  waiting
    ? h.div
        .class("keys-layer")
        .attr("tabindex", "-1")
        .ref(KeysLayer)
        .children(KeyPopup(h, { prefix: "Ctrl+A", groups, onKey: pressed }))
    : null

export const Shell = Html.component({
  name: "Shell",
  model: Model,
  message: Message,
  reads: { live: LiveRead }
}).make({
  init: () => ({ waiting: false }),
  update: {
    PrefixPressed: ($) => $.evolve({ waiting: true }).run(HtmlCommand.focus(KeysLayer, () => Component.noop)),
    KeyPressed: ($, { key }) => $.evolve({ waiting: false }).run(ran(asked(pressKey, { key }))),
    Asked: ($, request) => $.run(ran(request))
  },
  subscriptions: ($) => [HtmlSubscription.onDocument("keydown", fromKeyboard($.model), { preventDefault: true })],
  view: (h, model) => {
    const live = h.reads.live
    const waiting = waitingLine(live.presses, live.refusedPress)

    return h.div
      .class("storm")
      .attrs({
        "data-theme": live.viewer.theme,
        "data-motion": live.viewer.motion,
        "data-devtools": live.viewer.devtools ? "shown" : "hidden"
      })
      .children(
        ThemeStyle(h),
        OutboxStatus(h, {}),
        Option.match(currentScreen(live), {
          onNone: () => null,
          onSome: (screen) => placed(h, screen.root, screen.name)
        }),
        waiting === null ? null : h.p.class("press-waiting").attr("role", "status").children(waiting),
        KeysPopup(h, model.waiting)
      )
  }
})
