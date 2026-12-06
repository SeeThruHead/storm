import type { ActionKey } from "@storm/kernel/Ids.ts"
import { Effect } from "effect"
import { Reactive, View } from "spar"
import { Live } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { mine } from "./Outbox.ts"
import type { Pending, UserAction } from "./Outbox.ts"
import { OutboxSender } from "./OutboxSender.ts"

export type Failed = {
  readonly key: ActionKey
  readonly what: string
  readonly outcome: "failed" | "was not confirmed"
  readonly reason: string
}

const whatOf = (action: UserAction): string => {
  if (action._tag === "SendFromWindow") return `Message from ${action.payload.window}`
  if (action._tag === "StartTerminal") return "Opening a pane"
  if (action._tag === "StopTerminal") return "Closing a pane"
  if (action._tag === "SetPreferences") return "Saving your settings"
  if (action._tag === "AnswerQuestion") return "Answering a question"
  if (action._tag === "Snooze") return "Snoozing an inbox item"
  if (action._tag === "Reopen") return "Reopening an inbox item"
  if (action._tag === "MarkDone") return "Marking an inbox item done"
  return "Marking an inbox item read"
}

const yours = (state: LiveState): ReadonlyArray<Pending> => (state.me === null ? [] : mine(state.outbox, state.me))

export const waitingCount = (state: LiveState): number =>
  yours(state).filter((item) => item.state._tag === "Waiting").length

const stoppedOf = (item: Pending): ReadonlyArray<Failed> => {
  const what = whatOf(item.action)
  if (item.state._tag === "Failed") return [{ key: item.key, what, outcome: "failed", reason: item.state.reason }]
  if (item.state._tag !== "Unconfirmed") return []
  return [{ key: item.key, what, outcome: "was not confirmed", reason: item.state.reason }]
}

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
                <strong>{item.what}</strong> {item.outcome}: {item.reason}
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
