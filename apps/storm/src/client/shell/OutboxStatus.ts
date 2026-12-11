import type { ActionKey } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { hiddenUnless } from "@storm/design-system/aria.ts"
import { discardAction, retryAction } from "./Commands.ts"
import { LiveRead } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { ItemState, UserAction, mine } from "./Outbox.ts"
import type { Pending } from "./Outbox.ts"
import { AskedFields, asked, ran } from "./Run.ts"

export type Failed = {
  readonly key: ActionKey
  readonly what: string
  readonly reason: string
}

const whatOf = UserAction.match({
  SendFromWindow: (send) => `Message from ${send.payload.window}`,
  StartTerminal: () => "Opening a pane",
  StopTerminal: () => "Closing a pane",
  SetPreferences: () => "Saving your settings",
  AnswerQuestion: () => "Answering a question",
  MarkEvent: (mark) => `Marking an event ${mark.payload.mark} on the Timeline`,
  Snooze: () => "Snoozing an inbox item",
  Reopen: () => "Reopening an inbox item",
  MarkDone: () => "Marking an inbox item done",
  MarkRead: () => "Marking an inbox item read"
})

const yours = (state: LiveState): ReadonlyArray<Pending> => (state.me === null ? [] : mine(state.outbox, state.me))

export const waitingCount = (state: LiveState): number =>
  yours(state).filter((item) => ItemState.isAnyOf(["Waiting"])(item.state)).length

const stoppedOf = (item: Pending): ReadonlyArray<Failed> =>
  ItemState.isAnyOf(["Failed"])(item.state)
    ? [{ key: item.key, what: whatOf(item.action), reason: item.state.reason }]
    : []

export const failedItems = (state: LiveState): ReadonlyArray<Failed> => yours(state).flatMap(stoppedOf)

export const waitingLine = (count: number): string | null => {
  if (count === 0) return null

  return count === 1 ? "1 change waiting for Storm, trying again" : `${count} changes waiting for Storm, trying again`
}

const Message = UiSchema.TaggedEnum({ Asked: AskedFields })

type Message = typeof Message.Type

const retry = (key: ActionKey): Message => Message.Asked(asked(retryAction, { key }))

const discard = (key: ActionKey): Message => Message.Asked(asked(discardAction, { key }))

const FailedRow = (h: Html.H<Message>, item: Failed) =>
  h.li
    .key(item.key)
    .class("outbox-failed-item")
    .children(
      h.p.children(h.strong.children(item.what), ` failed: ${item.reason}`),
      h.button.attr("type", "button").class("btn").on("click", retry(item.key)).children("Retry"),
      h.button.attr("type", "button").class("btn").on("click", discard(item.key)).children("Discard")
    )

export const OutboxStatus = Html.component({
  name: "OutboxStatus",
  model: Schema.Null,
  message: Message,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  view: (h) => {
    const waiting = waitingLine(waitingCount(h.reads.live))
    const failed = failedItems(h.reads.live)

    return h.aside
      .class("outbox-status")
      .attr("aria-label", "Changes not yet saved")
      .attr("hidden", hiddenUnless(waiting !== null || failed.length > 0))
      .children(
        waiting === null ? null : h.p.attr("role", "status").children(waiting),
        h.ul.class("outbox-failed").children(failed.map((item) => FailedRow(h, item)))
      )
  }
})
