import { Message } from "@storm/design-system/components/Message.tsx"
import { ImageBlock, QuestionBlock, SecretBlock, ToolCard } from "@storm/design-system/components/Blocks.tsx"
import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.tsx"
import { MessageRail } from "@storm/design-system/components/Rail.tsx"
import type { RailItem } from "@storm/design-system/components/Rail.tsx"
import { SessionId } from "@storm/kernel/Ids.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { AnswerQuestion, ListSessions, StoreSecret, WatchTranscript } from "@storm/sessions/Actions.ts"
import type { TranscriptEntry } from "@storm/sessions/Session.ts"
import { Cause, DateTime, Effect, Option, Predicate, Redacted, Schema, Stream, pipe } from "effect"
import { Events, For, Props, Reactive, Show, UiState, View, compose, withEffectProps, withProps } from "spar"
import type { Action } from "spar"
import { memberFace } from "../faces.ts"
import { pickPrompt, resend, send } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import { chatAgent, composerHint, currentSlice, isWired, windowOf } from "../shell/Derive.ts"
import type { LiveState } from "../shell/Live.ts"
import { reconnecting } from "../shell/Reconnect.ts"
import { Sdk } from "../shell/Sdk.ts"
import { noTranscript, thread } from "../shell/Thread.ts"
import type { Ask, Call, ChatItem, Details, Line, Picture, Said, Secret, Sending, Transcript } from "../shell/Thread.ts"

const NoOptions = Schema.Struct({})

const clock = (at: DateTime.Utc): string => DateTime.formatIso(at).slice(11, 16)

const sliceName = (state: LiveState): string =>
  Option.match(currentSlice(state), { onNone: () => "", onSome: (slice) => slice.node })

const noDetails: Details = { calls: [], notes: [] }

const detailsTitle = (details: Details): string => details.calls.map((call) => call.tool).join(", ")

const detailsSummary = (details: Details): string =>
  details.notes.length === 0
    ? "sent"
    : `sent, ${details.notes.length === 1 ? "1 note" : `${details.notes.length} notes`}`

const DetailsCard = compose(
  withProps({
    details: Props.Reactive(Schema.Any),
    calls: Props.Reactive(Schema.Array(Schema.Any)),
    notes: Props.Reactive(Schema.Array(Schema.String))
  }),
  withEffectProps(
    Effect.fnUntraced(function* (props: { readonly details: Reactive.Reactive<Details> }) {
      const open = yield* UiState.make("open", Schema.Boolean, false)
      const first = yield* props.details.get
      return { open, onToggle: UiState.update(open, (now: boolean) => !now), title: detailsTitle(first) }
    })
  )
)((props) => (
  <div class="chat-tools chat-details">
    <ToolCard
      tool={props.title}
      summary={Reactive.map(props.details, detailsSummary)}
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
        <For each={props.notes} by={(note) => note}>
          {(note) => (
            <li>
              <span class="pill">note</span>
              <span>{note}</span>
            </li>
          )}
        </For>
      </ul>
    </ToolCard>
  </div>
))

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
        }),
        hasDetails: Reactive.map(props.said, (item) => item.details !== null),
        details: Reactive.map(props.said, (item) => item.details ?? noDetails)
      }
    })
  )
)((props) => (
  <>
    {props.body}
    <Show when={props.hasDetails}>
      <DetailsCard
        details={props.details}
        calls={Reactive.map(props.details, (details: Details) => details.calls)}
        notes={Reactive.map(props.details, (details: Details) => details.notes)}
      />
    </Show>
  </>
))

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

const others = (lines: ReadonlyArray<Line>, agent: string): string =>
  [...new Set(lines.flatMap((line) => [line.from, line.to]).filter((who) => who !== agent))].join(", ")

const chatterSummary = (lines: ReadonlyArray<Line>): string =>
  lines.length === 1 ? (lines[0]?.text ?? "") : `${lines.length} messages`

const ChatterRow = compose(
  withProps({ lines: Props.Reactive(Schema.Array(Schema.Any)), agent: Schema.String }),
  withEffectProps(
    Effect.fnUntraced(function* (props: {
      readonly lines: Reactive.Reactive<ReadonlyArray<Line>>
      readonly agent: string
    }) {
      const open = yield* UiState.make("open", Schema.Boolean, false)
      const first = yield* props.lines.get
      return {
        open,
        onToggle: UiState.update(open, (now: boolean) => !now),
        title: `Talk with ${others(first, props.agent)}`
      }
    })
  )
)((props) => (
  <div class="chat-tools">
    <ToolCard
      tool={props.title}
      summary={Reactive.map(props.lines, chatterSummary)}
      state="done"
      open={props.open}
      onToggle={props.onToggle}
    >
      <ul class="tool-calls">
        <For each={props.lines} by={(line) => line.key}>
          {(line) => (
            <li>
              <span class="pill">{Reactive.map(line, (now) => `${now.from} to ${now.to}`)}</span>
              <span>{Reactive.map(line, (now) => now.text)}</span>
            </li>
          )}
        </For>
      </ul>
    </ToolCard>
  </div>
))

const FullPicture = compose(withProps({ caption: Schema.String, src: Schema.String, onClose: Props.Action }))(
  (props) => (
    <Dialog title={props.caption} onClose={props.onClose}>
      <img class="picture-full" src={props.src} alt={props.caption} />
      <DialogFoot>
        <button type="button" class="btn" onClick={props.onClose}>
          Close
        </button>
      </DialogFoot>
    </Dialog>
  )
)

const PictureRow = compose(
  withProps({ picture: Props.Reactive(Schema.Any) }),
  withEffectProps(
    Effect.fnUntraced(function* (props: { readonly picture: Reactive.Reactive<Picture> }) {
      const first = yield* props.picture.get
      const open = yield* UiState.make("open", Schema.Boolean, false)
      const onClose = UiState.set(open, false)
      return {
        caption: first.caption,
        src: first.src,
        onOpen: UiState.set(open, true),
        full: yield* pipe(open, Reactive.when(FullPicture, { caption: first.caption, src: first.src, onClose }))
      }
    })
  )
)((props) => (
  <>
    <ImageBlock caption={props.caption} onOpen={props.onOpen}>
      <img src={props.src} alt={props.caption} />
    </ImageBlock>
    {props.full}
  </>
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

const AskRow = compose(
  withProps({
    ask: Props.Reactive(Schema.Any),
    slice: Props.Reactive(Schema.String),
    session: Props.Reactive(Schema.NullOr(Schema.String))
  }),
  withEffectProps(
    Effect.fnUntraced(function* (props: {
      readonly ask: Reactive.Reactive<Ask>
      readonly slice: Reactive.Reactive<string>
      readonly session: Reactive.Reactive<string | null>
    }) {
      const sdk = yield* Sdk
      const first = yield* props.ask.get
      const slice = yield* props.slice.get
      const answer = Reactive.map(props.ask, (now) => now.answer)
      const onAnswer = (picked: string) =>
        Effect.flatMap(props.session.get, (session) =>
          session === null
            ? Effect.void
            : sdk.actions
                .call(AnswerQuestion, { session: SessionId.make(session), question: first.entry, answer: picked })
                .pipe(Effect.catchCause((cause) => Effect.logWarning("Could not answer the question", cause)))
        )
      return {
        body: yield* View.child(QuestionBlock, {
          face: memberFace(slice, first.who),
          who: first.who,
          question: first.question,
          options: first.options,
          answer,
          armed: Reactive.map(answer, (now) => now === null),
          onAnswer
        })
      }
    })
  )
)((props) => <>{props.body}</>)

const SecretRow = compose(
  withProps({
    secret: Props.Reactive(Schema.Any),
    slice: Props.Reactive(Schema.String),
    session: Props.Reactive(Schema.NullOr(Schema.String))
  }),
  withEffectProps(
    Effect.fnUntraced(function* (props: {
      readonly secret: Reactive.Reactive<Secret>
      readonly slice: Reactive.Reactive<string>
      readonly session: Reactive.Reactive<string | null>
    }) {
      const sdk = yield* Sdk
      const first = yield* props.secret.get
      const slice = yield* props.slice.get
      const onStore = (value: string) =>
        Effect.flatMap(props.session.get, (session) =>
          session === null || value === ""
            ? Effect.void
            : sdk.actions
                .call(StoreSecret, {
                  session: SessionId.make(session),
                  request: first.entry,
                  value: Redacted.make(value)
                })
                .pipe(Effect.catchCause((cause) => Effect.logWarning("Could not store the secret", cause)))
        )
      return {
        body: yield* View.child(SecretBlock, {
          face: memberFace(slice, first.who),
          who: first.who,
          request: `${first.name}, ${first.reason}`,
          name: first.name,
          path: first.path,
          stored: Reactive.map(props.secret, (now) => now.stored),
          onStore
        })
      }
    })
  )
)((props) => <>{props.body}</>)

const ChatRow = compose(
  withProps({
    item: Props.Reactive(Schema.Any),
    slice: Props.Reactive(Schema.String),
    onRetry: Props.Callback(Schema.String),
    session: Props.Reactive(Schema.NullOr(Schema.String))
  }),
  withEffectProps(
    Effect.fnUntraced(function* (props: {
      readonly item: Reactive.Reactive<ChatItem>
      readonly slice: Reactive.Reactive<string>
      readonly onRetry: (key: string) => Action
      readonly session: Reactive.Reactive<string | null>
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
      if (first._tag === "Chatter") {
        return {
          body: yield* View.child(ChatterRow, {
            lines: Reactive.map(props.item, (item) => (item._tag === "Chatter" ? item.lines : [])),
            agent: first.who
          })
        }
      }
      if (first._tag === "Ask") {
        return { body: yield* View.child(AskRow, { ask: props.item, slice: props.slice, session: props.session }) }
      }
      if (first._tag === "Picture") {
        return { body: yield* View.child(PictureRow, { picture: props.item }) }
      }
      if (first._tag === "Secret") {
        return {
          body: yield* View.child(SecretRow, { secret: props.item, slice: props.slice, session: props.session })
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

const appended = (seen: Transcript, entry: TranscriptEntry): Transcript => ({
  ...seen,
  entries: [...seen.entries, entry]
})

const transcriptOf = (sdk: Sdk["Service"], agent: NodeName | null): Stream.Stream<Transcript> => {
  const empty: Transcript = { ...noTranscript, agent }
  if (agent === null) return Stream.make(empty)
  return Stream.unwrap(
    Effect.map(sdk.actions.call(ListSessions, { agent }), (sessions) =>
      Option.match(Option.fromNullishOr(sessions[0]), {
        onNone: () => Stream.make(empty),
        onSome: (session) =>
          sdk.actions
            .call(WatchTranscript, { session: session.id })
            .pipe(Stream.scan(() => ({ ...empty, session: session.id }), appended))
      })
    )
  ).pipe(
    Stream.tapCause((cause) =>
      Cause.hasInterruptsOnly(cause) ? Effect.void : Effect.logWarning("The transcript stopped", cause)
    ),
    Stream.catchIf(
      (error) => error._tag !== "RpcClientError",
      () => Stream.make(empty)
    ),
    Stream.retry(reconnecting),
    Stream.catchCause(() => Stream.make(empty))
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
            Stream.switchMap((picked) => transcriptOf(sdk, picked))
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
          session: Reactive.map(transcript, (now) => now.session),
          prompts: Reactive.map(items, promptsOf),
          active,
          slice: sdk.live.select(sliceName),
          draft,
          heading: sdk.live.select((state) =>
            Option.match(chatAgent(state), { onNone: () => "Chat", onSome: (picked) => `Chat with ${picked}` })
          ),
          wired: sdk.live.select(isWired),
          notWired: sdk.live.select((state) => !isWired(state)),
          placeholder: sdk.live.select(composerHint),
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
            {(item) => <ChatRow item={item} slice={props.slice} onRetry={props.onRetry} session={props.session} />}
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
