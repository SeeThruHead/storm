import type { ActionKey } from "@storm/kernel/Ids.ts"
import { Effect } from "effect"
import { Reactive, View } from "spar"
import { Live } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { ItemState, UserAction, mine } from "./Outbox.ts"
import type { Pending } from "./Outbox.ts"
import { OutboxSender } from "./OutboxSender.ts"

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

export const OutboxStatus = Effect.fn("OutboxStatus")(
  function* () {
    const live = yield* Live
    const outbox = yield* OutboxSender

    return {
      waiting: Reactive.map(live.state, (state) => waitingLine(waitingCount(state))),
      failed: Reactive.map(live.state, failedItems),
      onRetry: (key: ActionKey) => outbox.retry(key),
      onDiscard: (key: ActionKey) => outbox.discard(key)
    }
  },
  Effect.map(
    View.of((props) => (
      <aside
        class="outbox-status"
        aria-label="Changes not yet saved"
        hidden={props.waiting === null && props.failed.length === 0}
      >
        {props.waiting === null ? null : <p role="status">{props.waiting}</p>}
        <ul class="outbox-failed">
          {props.failed.map((item) => (
            <li key={item.key} class="outbox-failed-item">
              <p>
                <strong>{item.what}</strong> failed: {item.reason}
              </p>
              <button type="button" class="btn" onClick={() => props.onRetry(item.key)}>
                Retry
              </button>
              <button type="button" class="btn" onClick={() => props.onDiscard(item.key)}>
                Discard
              </button>
            </li>
          ))}
        </ul>
      </aside>
    ))
  )
)
