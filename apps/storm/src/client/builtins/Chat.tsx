import { Message } from "@storm/design-system/components/Message.tsx"
import { QuestionBlock, SecretBlock, ToolCard } from "@storm/design-system/components/Blocks.tsx"
import { MessageRail } from "@storm/design-system/components/Rail.tsx"
import { SessionId } from "@storm/kernel/Ids.ts"
import type { ActionKey } from "@storm/kernel/Ids.ts"
import { StoreSecret } from "@storm/sessions/Actions.ts"
import { DateTime, Effect, Option, Predicate, Redacted, Schema, Stream } from "effect"
import { Events, Props, Reactive, UiState, View } from "spar"
import type { Action } from "spar"
import { memberFace } from "../faces.ts"
import { PictureRow } from "./Picture.tsx"
import { answerQuestion, pickPrompt, retryAction, send } from "../shell/Commands.ts"
import { define, noEvents } from "../shell/Component.ts"
import {
  answerRefusal,
  chatAgent,
  chatItems,
  chatSession,
  composerHint,
  currentSlice,
  isWired,
  prompts
} from "../shell/Derive.ts"
import type { LiveState } from "../shell/Live.ts"
import { Sdk } from "../shell/Sdk.ts"
import type { Ask, Call, ChatItem, Details, Line, Said, Secret } from "../shell/Thread.ts"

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

const DetailsCard = Effect.fn("DetailsCard")(
  function* (props: { readonly details: Reactive.Reactive<Details> }) {
    const open = yield* UiState.make("open", Schema.Boolean, false)
    const first = yield* props.details.get
    return {
      details: props.details,
      open: UiState.value(open),
      onToggle: UiState.update(open, (now: boolean) => !now),
      title: detailsTitle(first)
    }
  },
  Effect.map(
    View.of((props) => (
      <div class="chat-tools chat-details">
        <ToolCard
          tool={props.title}
          summary={detailsSummary(props.details)}
          state="done"
          open={props.open}
          onToggle={props.onToggle}
        >
          <ul class="tool-calls">
            {props.details.calls.map((call) => (
              <li key={call.key}>
                <span class="pill">{call.tool}</span>
                <span class="mono">{call.summary}</span>
              </li>
            ))}
            {props.details.notes.map((note) => (
              <li key={note}>
                <span class="pill">note</span>
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </ToolCard>
      </div>
    ))
  )
)

const SaidMessage = Effect.fn("SaidMessage")(
  function* (props: { readonly said: Reactive.Reactive<Said>; readonly slice: Reactive.Reactive<string> }) {
    const first = yield* props.said.get
    const slice = yield* props.slice.get
    return {
      face: first.mine ? { _tag: "Me" as const } : memberFace(slice, first.who),
      who: first.mine ? "Shane" : first.who,
      time: clock(first.at),
      text: Reactive.map(props.said, (item) => item.text),
      hasDetails: Reactive.map(props.said, (item) => item.details !== null),
      details: Reactive.map(props.said, (item) => item.details ?? noDetails)
    }
  },
  Effect.map(
    View.of((props) => (
      <>
        <Message face={props.face} who={props.who} time={props.time}>
          {props.text}
        </Message>
        {props.hasDetails ? <DetailsCard details={View.live(props.details)} /> : null}
      </>
    ))
  )
)

const toolTitle = (calls: ReadonlyArray<Call>): string =>
  calls.length === 1 ? (calls[0]?.tool ?? "Tool") : `${calls.length} tools`

const toolSummary = (calls: ReadonlyArray<Call>): string =>
  calls.length === 1 ? (calls[0]?.summary ?? "") : calls.map((call) => call.tool).join(", ")

const ToolsRow = Effect.fn("ToolsRow")(
  function* (props: { readonly calls: Reactive.Reactive<ReadonlyArray<Call>> }) {
    const open = yield* UiState.make("open", Schema.Boolean, false)
    const first = yield* props.calls.get
    return {
      calls: props.calls,
      open: UiState.value(open),
      onToggle: UiState.update(open, (now: boolean) => !now),
      tool: toolTitle(first)
    }
  },
  Effect.map(
    View.of((props) => (
      <div class="chat-tools">
        <ToolCard
          tool={props.tool}
          summary={toolSummary(props.calls)}
          state="done"
          open={props.open}
          onToggle={props.onToggle}
        >
          <ul class="tool-calls">
            {props.calls.map((call) => (
              <li key={call.key}>
                <span class="pill">{call.tool}</span>
                <span class="mono">{call.summary}</span>
              </li>
            ))}
          </ul>
        </ToolCard>
      </div>
    ))
  )
)

const others = (lines: ReadonlyArray<Line>, agent: string): string =>
  [...new Set(lines.flatMap((line) => [line.from, line.to]).filter((who) => who !== agent))].join(", ")

const chatterSummary = (lines: ReadonlyArray<Line>): string =>
  lines.length === 1 ? (lines[0]?.text ?? "") : `${lines.length} messages`

const ChatterRow = Effect.fn("ChatterRow")(
  function* (props: { readonly lines: Reactive.Reactive<ReadonlyArray<Line>>; readonly agent: string }) {
    const open = yield* UiState.make("open", Schema.Boolean, false)
    const first = yield* props.lines.get
    return {
      lines: props.lines,
      open: UiState.value(open),
      onToggle: UiState.update(open, (now: boolean) => !now),
      title: `Talk with ${others(first, props.agent)}`
    }
  },
  Effect.map(
    View.of((props) => (
      <div class="chat-tools">
        <ToolCard
          tool={props.title}
          summary={chatterSummary(props.lines)}
          state="done"
          open={props.open}
          onToggle={props.onToggle}
        >
          <ul class="tool-calls">
            {props.lines.map((line) => (
              <li key={line.key}>
                <span class="pill">{`${line.from} to ${line.to}`}</span>
                <span>{line.text}</span>
              </li>
            ))}
          </ul>
        </ToolCard>
      </div>
    ))
  )
)

const SendingRow = Props.view({ text: Schema.String, failed: Schema.NullOr(Schema.String), onRetry: Props.Action })(
  ({ text, failed, onRetry }) => (
    <div class="chat-sending" data-failed={String(failed !== null)}>
      <p class="chat-sending-text">{text}</p>
      <p class="chat-sending-state" role="status">
        {failed ?? "Sending"}
      </p>
      <button type="button" class="btn" hidden={failed === null} onClick={onRetry}>
        Send again
      </button>
    </div>
  )
)

const refusedState = UiState.make("refusal", Schema.String, "")

const showRefusal = (refusal: UiState.UiState<string>) =>
  Effect.fnUntraced(function* (refused: { readonly message: string }) {
    yield* UiState.set(refusal, refused.message)
  })

const Refusal = Props.view({ text: Schema.String })(({ text }) => (
  <p class="muted" role="alert" hidden={text === ""}>
    {text}
  </p>
))

const AskRow = Effect.fn("AskRow")(
  function* (props: {
    readonly ask: Reactive.Reactive<Ask>
    readonly slice: Reactive.Reactive<string>
    readonly session: Reactive.Reactive<string | null>
  }) {
    const sdk = yield* Sdk
    const first = yield* props.ask.get
    const slice = yield* props.slice.get
    const onAnswer = (picked: string) =>
      Effect.flatMap(props.session.get, (session) =>
        session === null
          ? Effect.void
          : sdk.commands.run(answerQuestion, {
              session: SessionId.make(session),
              question: first.entry,
              answer: picked
            })
      )
    return {
      face: memberFace(slice, first.who),
      who: first.who,
      question: first.question,
      options: first.options,
      answer: Reactive.map(props.ask, (now) => now.answer),
      armed: Reactive.map(props.ask, (now) => now.answer === null && !now.expired),
      onAnswer,
      refusal: sdk.live.select(answerRefusal(first.entry))
    }
  },
  Effect.map(
    View.of((props) => (
      <>
        <QuestionBlock
          face={props.face}
          who={props.who}
          question={props.question}
          options={props.options}
          answer={props.answer}
          armed={props.armed}
          onAnswer={props.onAnswer}
        />
        <Refusal text={props.refusal} />
      </>
    ))
  )
)

const SecretRow = Effect.fn("SecretRow")(
  function* (props: {
    readonly secret: Reactive.Reactive<Secret>
    readonly slice: Reactive.Reactive<string>
    readonly session: Reactive.Reactive<string | null>
  }) {
    const sdk = yield* Sdk
    const first = yield* props.secret.get
    const slice = yield* props.slice.get
    const refusal = yield* refusedState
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
              .pipe(
                Effect.catchTag("NotWiredToWindow", showRefusal(refusal)),
                Effect.catchCause((cause) => Effect.logWarning("Could not store the secret", cause))
              )
      )
    return {
      face: memberFace(slice, first.who),
      who: first.who,
      request: `${first.name}, ${first.reason}`,
      name: first.name,
      path: first.path,
      stored: Reactive.map(props.secret, (now) => now.stored),
      onStore,
      refusal: sdk.live.select(answerRefusal(first.entry))
    }
  },
  Effect.map(
    View.of((props) => (
      <>
        <SecretBlock
          face={props.face}
          who={props.who}
          request={props.request}
          name={props.name}
          path={props.path}
          stored={props.stored}
          onStore={props.onStore}
        />
        <Refusal text={props.refusal} />
      </>
    ))
  )
)

const rowOf = Effect.fnUntraced(function* (props: {
  readonly item: Reactive.Reactive<ChatItem>
  readonly slice: Reactive.Reactive<string>
  readonly onRetry: (key: ActionKey) => Action
  readonly session: Reactive.Reactive<string | null>
}) {
  const first = yield* props.item.get
  if (first._tag === "Said") {
    return yield* View.mount(SaidMessage, {
      said: Reactive.map(props.item, (item) => (item._tag === "Said" ? item : first)),
      slice: props.slice
    })
  }
  if (first._tag === "Tools") {
    return yield* View.mount(ToolsRow, {
      calls: Reactive.map(props.item, (item) => (item._tag === "Tools" ? item.calls : first.calls))
    })
  }
  if (first._tag === "Chatter") {
    return yield* View.mount(ChatterRow, {
      lines: Reactive.map(props.item, (item) => (item._tag === "Chatter" ? item.lines : first.lines)),
      agent: first.who
    })
  }
  if (first._tag === "Ask") {
    return yield* View.mount(AskRow, {
      ask: Reactive.map(props.item, (item) => (item._tag === "Ask" ? item : first)),
      slice: props.slice,
      session: props.session
    })
  }
  if (first._tag === "Picture") {
    return yield* View.mount(PictureRow, {
      picture: Reactive.map(props.item, (item) => (item._tag === "Picture" ? item : first))
    })
  }
  if (first._tag === "Secret") {
    return yield* View.mount(SecretRow, {
      secret: Reactive.map(props.item, (item) => (item._tag === "Secret" ? item : first)),
      slice: props.slice,
      session: props.session
    })
  }
  return yield* View.mount(SendingRow, {
    text: Reactive.map(props.item, (item) => (item._tag === "Sending" ? item.text : first.text)),
    failed: Reactive.map(props.item, (item) => (item._tag === "Sending" ? item.failed : first.failed)),
    onRetry: props.onRetry(first.key)
  })
})

const ChatRow = Effect.fn("ChatRow")(
  function* (props: {
    readonly item: Reactive.Reactive<ChatItem>
    readonly slice: Reactive.Reactive<string>
    readonly onRetry: (key: ActionKey) => Action
    readonly session: Reactive.Reactive<string | null>
  }) {
    const first = yield* props.item.get
    return { id: `msg-${first.key}`, body: yield* rowOf(props) }
  },
  Effect.map(
    View.of((props) => (
      <div class="chat-item" id={props.id}>
        {props.body}
      </div>
    ))
  )
)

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
  view: Effect.fn("Chat")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk
      const draft = yield* UiState.make("draft", Schema.String, "")
      const active = sdk.live.select((state) => state.viewer.prompt)
      yield* Effect.forkScoped(Stream.runForEach(active.changes, scrollTo))
      const sendTyped = (text: string) => (text === "" ? Effect.void : sdk.commands.run(send, { text }))
      return {
        items: sdk.live.select(chatItems),
        session: sdk.live.select(chatSession),
        prompts: sdk.live.select(prompts),
        active,
        slice: sdk.live.select(sliceName),
        draft: UiState.value(draft),
        heading: sdk.live.select((state) =>
          Option.match(chatAgent(state), { onNone: () => "Chat", onSome: (picked) => `Chat with ${picked}` })
        ),
        wired: sdk.live.select(isWired),
        placeholder: sdk.live.select(composerHint),
        onRetry: (key: ActionKey) => sdk.commands.run(retryAction, { key }),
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
    },
    Effect.map(
      View.of((props) => (
        <section class="stage-area chat" aria-label={props.heading}>
          <h2 class="visually-hidden">{props.heading}</h2>
          <div class="chat-body">
            <div class="chat-thread" role="log" aria-label="Messages" tabIndex={0}>
              <div class="chat-items">
                {props.items.map((item) => (
                  <ChatRow
                    key={item.key}
                    item={View.live(item)}
                    slice={View.live(props.slice)}
                    onRetry={props.onRetry}
                    session={View.live(props.session)}
                  />
                ))}
              </div>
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
              disabled={!props.wired}
              value={props.draft}
              onInput={props.onType}
              onKeydown={props.onKey}
            />
            <button type="submit" class="btn primary" disabled={!props.wired}>
              Send
            </button>
          </form>
        </section>
      ))
    )
  )
})
