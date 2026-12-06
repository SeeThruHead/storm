import { Message } from "@storm/design-system/components/Message.tsx"
import { ToolCard } from "@storm/design-system/components/Blocks.tsx"
import { MessageRail } from "@storm/design-system/components/Rail.tsx"
import type { RailItem } from "@storm/design-system/components/Rail.tsx"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { ListSessions, WatchTranscript } from "@storm/sessions/Actions.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { Cause, DateTime, Effect, Option, Predicate, Schema, Stream } from "effect"
import { Events, For, Props, Reactive, UiState, View, compose, withEffectProps, withProps } from "spar"
import type { Action } from "spar"
import { memberFace } from "../faces.ts"
import { pickPrompt, resend, send } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { chatAgent, currentSlice, isWired, windowOf } from "../shell/Derive.ts"
import type { LiveState } from "../shell/Live.ts"
import { Sdk } from "../shell/Sdk.ts"
import { noTranscript, thread } from "../shell/Thread.ts"
import type { Call, ChatItem, Said, Sending, Transcript } from "../shell/Thread.ts"

const NoOptions = Schema.Struct({})

const noEntries: ReadonlyArray<TranscriptEntry> = []

const clock = (at: DateTime.Utc): string => DateTime.formatIso(at).slice(11, 16)

const sliceName = (state: LiveState): string =>
  Option.match(currentSlice(state), { onNone: () => "", onSome: (slice) => slice.node })

const SaidMessage = compose(
  withProps({ said: Props.Reactive(Schema.Any), slice: Props.Reactive(Schema.String) }),
  withEffectProps(
    Effect.fnUntraced(function* (props: {
      readonly said: Reactive.Reactive<Said>
      readonly slice: Reactive.Reactive<string>
    }) {
      const first = yield* props.said.get
      const slice = yield* props.slice.get
      return {
        body: yield* View.child(Message, {
          face: first.mine ? { _tag: "Me" } : memberFace(slice, first.who),
          who: first.mine ? "Shane" : first.who,
          time: clock(first.at),
          children: Reactive.map(props.said, (item) => item.text)
        })
      }
    })
  )
)((props) => <>{props.body}</>)

const toolTitle = (calls: ReadonlyArray<Call>): string =>
  calls.length === 1 ? (calls[0]?.tool ?? "Tool") : `${calls.length} tools`

const toolSummary = (calls: ReadonlyArray<Call>): string =>
  calls.length === 1 ? (calls[0]?.summary ?? "") : calls.map((call) => call.tool).join(", ")

const ToolsRow = compose(
  withProps({ calls: Props.Reactive(Schema.Array(Schema.Any)) }),
  withEffectProps(
    Effect.fnUntraced(function* (props: { readonly calls: Reactive.Reactive<ReadonlyArray<Call>> }) {
      const open = yield* UiState.make("open", Schema.Boolean, false)
      const first = yield* props.calls.get
      return { open, onToggle: UiState.update(open, (now: boolean) => !now), tool: toolTitle(first) }
    })
  )
)((props) => (
  <div class="chat-tools">
    <ToolCard
      tool={props.tool}
      summary={Reactive.map(props.calls, toolSummary)}
      state="done"
      open={props.open}
      onToggle={props.onToggle}
    >
      <ul class="tool-calls">
        <For each={props.calls} by={(call) => call.key}>
          {(call) => (
            <li>
              <span class="pill">{Reactive.map(call, (now) => now.tool)}</span>
              <span class="mono">{Reactive.map(call, (now) => now.summary)}</span>
            </li>
          )}
        </For>
      </ul>
    </ToolCard>
  </div>
))

const SendingRow = compose(withProps({ sending: Props.Reactive(Schema.Any), onRetry: Props.Action }))((props) => (
  <div class="chat-sending" data-failed={Reactive.map(props.sending, (item: Sending) => String(item.failed !== null))}>
    <p class="chat-sending-text">{Reactive.map(props.sending, (item: Sending) => item.text)}</p>
    <p class="chat-sending-state" role="status">
      {Reactive.map(props.sending, (item: Sending) => item.failed ?? "Sending")}
    </p>
    <button
      type="button"
      class="btn"
      hidden={Reactive.map(props.sending, (item: Sending) => item.failed === null)}
      onClick={props.onRetry}
    >
      Send again
    </button>
  </div>
))

const ChatRow = compose(
  withProps({
    item: Props.Reactive(Schema.Any),
    slice: Props.Reactive(Schema.String),
    onRetry: Props.Callback(Schema.String)
  }),
  withEffectProps(
    Effect.fnUntraced(function* (props: {
      readonly item: Reactive.Reactive<ChatItem>
      readonly slice: Reactive.Reactive<string>
      readonly onRetry: (key: string) => Action
    }) {
      const first = yield* props.item.get
      if (first._tag === "Said") {
        return { body: yield* View.child(SaidMessage, { said: props.item, slice: props.slice }) }
      }
      if (first._tag === "Tools") {
        return {
          body: yield* View.child(ToolsRow, {
            calls: Reactive.map(props.item, (item) => (item._tag === "Tools" ? item.calls : []))
          })
        }
      }
      return { body: yield* View.child(SendingRow, { sending: props.item, onRetry: props.onRetry(first.key) }) }
    })
  )
)((props) => (
  <div class="chat-item" id={Reactive.map(props.item, (now) => `msg-${now.key}`)}>
    {props.body}
  </div>
))

const transcriptOf = (sdk: Sdk["Service"], agent: NodeName | null): Stream.Stream<ReadonlyArray<TranscriptEntry>> => {
  if (agent === null) return Stream.make(noEntries)
  return Stream.unwrap(
    Effect.map(sdk.actions.call(ListSessions, { agent }), (sessions) =>
      Option.match(Option.fromNullishOr(sessions[0]), {
        onNone: () => Stream.make(noEntries),
        onSome: (session) =>
          sdk.actions.call(WatchTranscript, { session: session.id }).pipe(
            Stream.scan(
              () => noEntries,
              (seen: ReadonlyArray<TranscriptEntry>, entry: TranscriptEntry): ReadonlyArray<TranscriptEntry> => [
                ...seen,
                entry
              ]
            )
          )
      })
    )
  ).pipe(
    Stream.tapCause((cause) =>
      Cause.hasInterruptsOnly(cause) ? Effect.void : Effect.logWarning("The transcript stopped", cause)
    ),
    Stream.catchCause(() => Stream.make(noEntries))
  )
}

const promptsOf = (items: ReadonlyArray<ChatItem>): ReadonlyArray<RailItem> =>
  items.flatMap((item, at) => {
    if (item._tag !== "Said" || !item.mine) return []
    const reply = items.slice(at + 1).find((later): later is Said => later._tag === "Said")
    return [{ id: item.key, label: item.text, reply: reply !== undefined && !reply.mine ? reply.text : "" }]
  })

const typed = (form: HTMLFormElement): string => {
  const value = new FormData(form).get("message")
  return Predicate.isString(value) ? value.trim() : ""
}

const placeholderOf = (state: LiveState): string => {
  if (isWired(state))
    return Option.match(chatAgent(state), { onNone: () => "Message", onSome: (agent) => `Message ${agent}` })
  return Option.match(chatAgent(state), {
    onNone: () => "There is no one here to send to",
    onSome: (agent) => `${agent} is not wired to your window, so you can read along but not send`
  })
}

const scrollTo = (key: string | null) =>
  Effect.sync(() =>
    key === null ? undefined : document.getElementById(`msg-${key}`)?.scrollIntoView({ block: "center" })
  )

const isSend = (event: KeyboardEvent): boolean => event.key === "Enter" && !event.shiftKey

export const Chat = define({
  name: "storm/chat",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
        const sdk = yield* Sdk
        const agent = sdk.live.select((state) => Option.getOrNull(chatAgent(state)))
        const transcript = yield* Reactive.fromStream(
          noTranscript,
          Stream.concat(Stream.fromEffect(agent.get), agent.changes).pipe(
            Stream.changes,
            Stream.switchMap((picked) =>
              Stream.map(transcriptOf(sdk, picked), (entries): Transcript => ({ agent: picked, entries }))
            )
          )
        )
        const both = yield* Reactive.zip(
          sdk.live.select((state) => state),
          transcript
        )
        const items = Reactive.map(both, ([state, leader]) =>
          Option.match(windowOf(state), {
            onNone: () => [],
            onSome: (window) =>
              thread(window, Object.values(state.messages), leader, isWired(state) ? state.outbox : [])
          })
        )
        const draft = yield* UiState.make("draft", Schema.String, "")
        const active = sdk.live.select((state) => state.viewer.prompt)
        yield* Effect.forkScoped(Stream.runForEach(active.changes, scrollTo))
        const sendTyped = (text: string) => (text === "" ? Effect.void : sdk.commands.run(send, { text }))
        return {
          items,
          prompts: Reactive.map(items, promptsOf),
          active,
          slice: sdk.live.select(sliceName),
          draft,
          heading: sdk.live.select((state) =>
            Option.match(chatAgent(state), { onNone: () => "Chat", onSome: (picked) => `Chat with ${picked}` })
          ),
          wired: sdk.live.select(isWired),
          notWired: sdk.live.select((state) => !isWired(state)),
          placeholder: sdk.live.select(placeholderOf),
          onRetry: (key: string) => sdk.commands.run(resend, { key }),
          onJump: (key: string) => sdk.commands.run(pickPrompt, { key }),
          onType: (event: Event & { readonly currentTarget: HTMLTextAreaElement }) =>
            UiState.set(draft, event.currentTarget.value),
          onSubmit: (event: SubmitEvent & { readonly currentTarget: HTMLFormElement }) => [
            sendTyped(typed(event.currentTarget)),
            UiState.set(draft, "")
          ],
          onKey: (event: KeyboardEvent & { readonly currentTarget: HTMLTextAreaElement }) =>
            isSend(event)
              ? [
                  Effect.sync(() => event.preventDefault()),
                  sendTyped(event.currentTarget.value.trim()),
                  UiState.set(draft, "")
                ]
              : []
        }
      })
    )
  )((props) => (
    <section class="stage-area chat" aria-label={props.heading}>
      <h2 class="visually-hidden">{props.heading}</h2>
      <div class="chat-body">
        <div class="chat-thread" role="log" aria-label="Messages" tabIndex={0}>
          <For each={props.items} by={(item) => item.key}>
            {(item) => <ChatRow item={item} slice={props.slice} onRetry={props.onRetry} />}
          </For>
        </div>
        <div class="chat-rail">
          <MessageRail items={props.prompts} active={props.active} onJump={props.onJump} />
        </div>
      </div>
      <form class="composer" onSubmit={Events.prevent(props.onSubmit)}>
        <textarea
          name="message"
          rows={2}
          aria-label="Message"
          placeholder={props.placeholder}
          disabled={props.notWired}
          value={props.draft}
          onInput={props.onType}
          onKeydown={props.onKey}
        />
        <button type="submit" class="btn primary" disabled={props.notWired}>
          Send
        </button>
      </form>
    </section>
  ))
})
