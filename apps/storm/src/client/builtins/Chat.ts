import { Face } from "@storm/design-system/components/Avatar.ts"
import { Message as MessageBlock } from "@storm/design-system/components/Message.ts"
import { QuestionBlock, SecretBlock, ToolCard } from "@storm/design-system/components/Blocks.ts"
import { MessageRail } from "@storm/design-system/components/Rail.ts"
import { flag, hiddenUnless } from "@storm/design-system/aria.ts"
import { EntryId, SessionId } from "@storm/kernel/Ids.ts"
import { DateTime, Effect, Option, Schema, Stream } from "effect"
import type { Redacted } from "effect"
import { Command, Subscription, UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { memberFace } from "../faces.ts"
import { PictureRow } from "./Picture.ts"
import { answerQuestion, pickPrompt, retryAction, send } from "../shell/Commands.ts"
import { Placed, register } from "../shell/Component.ts"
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
import { Live, LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"
import { AskedFields, asked, ran } from "../shell/Run.ts"
import { StoreSecret } from "../shell/StoreSecret.ts"
import { ChatItem } from "../shell/Thread.ts"
import type { Ask, Call, Chatter, Details, Line, Said, Secret, Sending, Tools } from "../shell/Thread.ts"

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  DraftSent: {},
  Toggled: { key: Schema.String },
  Answered: { question: EntryId, answer: Schema.String },
  SecretGiven: { request: EntryId, value: Schema.Redacted(Schema.String) },
  SecretAnswered: { request: EntryId, refusal: Schema.String },
  Asked: AskedFields
})

type Message = typeof Message.Type

type H = Html.H<Message>

const Model = Schema.Struct({
  draft: Schema.String,
  open: Schema.Array(Schema.String),
  refused: Schema.Record(Schema.String, Schema.String)
})

type Model = typeof Model.Type

type Row = { readonly state: LiveState; readonly model: Model }

const clock = (at: DateTime.Utc): string => DateTime.formatIso(at).slice(11, 16)

const sliceName = (state: LiveState): string =>
  Option.match(currentSlice(state), { onNone: () => "", onSome: (slice) => slice.node })

const heading = (state: LiveState): string =>
  Option.match(chatAgent(state), { onNone: () => "Chat", onSome: (picked) => `Chat with ${picked}` })

const isOpen = (model: Model, key: string): boolean => model.open.includes(key)

const toggled = (open: ReadonlyArray<string>, key: string): ReadonlyArray<string> =>
  open.includes(key) ? open.filter((one) => one !== key) : [...open, key]

const detailsTitle = (details: Details): string => details.calls.map((call) => call.tool).join(", ")

const detailsSummary = (details: Details): string =>
  details.notes.length === 0
    ? "sent"
    : `sent, ${details.notes.length === 1 ? "1 note" : `${details.notes.length} notes`}`

const toolTitle = (calls: ReadonlyArray<Call>): string =>
  calls.length === 1 ? (calls[0]?.tool ?? "Tool") : `${calls.length} tools`

const toolSummary = (calls: ReadonlyArray<Call>): string =>
  calls.length === 1 ? (calls[0]?.summary ?? "") : calls.map((call) => call.tool).join(", ")

const others = (lines: ReadonlyArray<Line>, agent: string): string =>
  [...new Set(lines.flatMap((line) => [line.from, line.to]).filter((who) => who !== agent))].join(", ")

const chatterSummary = (lines: ReadonlyArray<Line>): string =>
  lines.length === 1 ? (lines[0]?.text ?? "") : `${lines.length} messages`

const callRow = (h: H, call: Call) =>
  h.li.key(call.key).children(h.span.class("pill").children(call.tool), h.span.class("mono").children(call.summary))

const noteRow = (h: H, note: string) =>
  h.li.key(note).children(h.span.class("pill").children("note"), h.span.children(note))

const lineRow = (h: H, line: Line) =>
  h.li.key(line.key).children(h.span.class("pill").children(`${line.from} to ${line.to}`), h.span.children(line.text))

const Folded = (
  h: H,
  {
    key,
    tool,
    summary,
    open,
    rows
  }: {
    readonly key: string
    readonly tool: string
    readonly summary: string
    readonly open: boolean
    readonly rows: View.Input<Message>
  }
) =>
  ToolCard(h, {
    tool,
    summary,
    state: "done",
    open,
    onToggle: Message.Toggled({ key }),
    children: h.ul.class("tool-calls").children(rows)
  })

const DetailsCard = (
  h: H,
  { said, details, model }: { readonly said: Said; readonly details: Details; readonly model: Model }
) =>
  h.div.class("chat-tools chat-details").children(
    Folded(h, {
      key: `${said.key} details`,
      tool: detailsTitle(details),
      summary: detailsSummary(details),
      open: isOpen(model, `${said.key} details`),
      rows: [...details.calls.map((call) => callRow(h, call)), ...details.notes.map((note) => noteRow(h, note))]
    })
  )

const SaidRow = (h: H, said: Said, { state, model }: Row) => [
  MessageBlock(h, {
    face: said.mine ? Face.cases.Me.make({}) : memberFace(sliceName(state), said.who),
    who: said.mine ? "Shane" : said.who,
    time: clock(said.at),
    children: said.text
  }),
  said.details === null ? null : DetailsCard(h, { said, details: said.details, model })
]

const ToolsRow = (h: H, tools: Tools, { model }: Row) =>
  h.div.class("chat-tools").children(
    Folded(h, {
      key: tools.key,
      tool: toolTitle(tools.calls),
      summary: toolSummary(tools.calls),
      open: isOpen(model, tools.key),
      rows: tools.calls.map((call) => callRow(h, call))
    })
  )

const ChatterRow = (h: H, chatter: Chatter, { model }: Row) =>
  h.div.class("chat-tools").children(
    Folded(h, {
      key: chatter.key,
      tool: `Talk with ${others(chatter.lines, chatter.who)}`,
      summary: chatterSummary(chatter.lines),
      open: isOpen(model, chatter.key),
      rows: chatter.lines.map((line) => lineRow(h, line))
    })
  )

const SendingRow = (h: H, sending: Sending) =>
  h.div
    .class("chat-sending")
    .attr("data-failed", flag(sending.failed !== null))
    .children(
      h.p.class("chat-sending-text").children(sending.text),
      h.p
        .class("chat-sending-state")
        .attr("role", "status")
        .children(sending.failed ?? "Sending"),
      h.button
        .attrs({ type: "button", class: "btn", hidden: hiddenUnless(sending.failed !== null) })
        .on("click", Message.Asked(asked(retryAction, { key: sending.key })))
        .children("Send again")
    )

const Refusal = (h: H, text: string) =>
  h.p.attrs({ class: "muted", role: "alert", hidden: hiddenUnless(text !== "") }).children(text)

const AskRow = (h: H, ask: Ask, { state }: Row) => [
  QuestionBlock(h, {
    face: memberFace(sliceName(state), ask.who),
    who: ask.who,
    question: ask.question,
    options: ask.options,
    answer: ask.answer,
    armed: ask.answer === null && !ask.expired,
    onAnswer: (answer) => Message.Answered({ question: ask.entry, answer })
  }),
  Refusal(h, answerRefusal(ask.entry)(state))
]

const secretRefusal = (secret: Secret, { state, model }: Row): string => {
  const outboxRefusal = answerRefusal(secret.entry)(state)

  return outboxRefusal === "" ? (model.refused[secret.entry] ?? "") : outboxRefusal
}

const SecretRow = (h: H, secret: Secret, row: Row) => [
  SecretBlock(h, {
    face: memberFace(sliceName(row.state), secret.who),
    who: secret.who,
    request: `${secret.name}, ${secret.reason}`,
    name: secret.name,
    path: secret.path,
    stored: secret.stored,
    onStore: (value) => Message.SecretGiven({ request: secret.entry, value })
  }),
  Refusal(h, secretRefusal(secret, row))
]

const ItemBody = (h: H, item: ChatItem, row: Row) =>
  ChatItem.$match(item, {
    Said: (said) => SaidRow(h, said, row),
    Tools: (tools) => ToolsRow(h, tools, row),
    Chatter: (chatter) => ChatterRow(h, chatter, row),
    Ask: (ask) => AskRow(h, ask, row),
    Picture: (picture) => PictureRow(h, { key: picture.key, props: { caption: picture.caption, src: picture.src } }),
    Secret: (secret) => SecretRow(h, secret, row),
    Sending: (sending) => SendingRow(h, sending)
  })

const ChatRow = (h: H, item: ChatItem, row: Row) =>
  h.div
    .key(item.key)
    .class("chat-item")
    .attr("id", `msg-${item.key}`)
    .children(ItemBody(h, item, row))

const scrollTo = (key: string | null) =>
  Effect.sync(() =>
    key === null ? undefined : document.getElementById(`msg-${key}`)?.scrollIntoView({ block: "center" })
  )

const promptFollowed = Subscription.make(
  "PromptFollowed",
  Stream.unwrap(
    Effect.map(Effect.service(Live), (live) =>
      live.state.watch((state) => state.viewer.prompt).pipe(Stream.drop(1), Stream.mapEffect(scrollTo), Stream.drain)
    )
  )
)

const isSend = (press: { readonly key: string; readonly shift: boolean }): boolean =>
  press.key === "Enter" && !press.shift

const Composer = (h: H, { state, draft }: { readonly state: LiveState; readonly draft: string }) =>
  h.form
    .class("composer")
    .on("submit", Message.DraftSent(), { preventDefault: true })
    .children(
      h.textarea
        .attrs({ name: "message", rows: "2", "aria-label": "Message", placeholder: composerHint(state) })
        .disabled(!isWired(state))
        .value(draft)
        .on("input", ({ value }) => Message.Typed({ text: value }))
        .on("keydown", (press) => (isSend(press) ? Message.DraftSent() : undefined), { preventDefault: true }),
      h.button.attrs({ type: "submit", class: "btn primary" }).disabled(!isWired(state)).children("Send")
    )

const storeSecret = ({
  session,
  request,
  value
}: {
  readonly session: string | null
  readonly request: EntryId
  readonly value: Redacted.Redacted
}) =>
  session === null
    ? []
    : [
        StoreSecret.make({ session: SessionId.make(session), request, value }).pipe(
          Command.map((refusal) => Message.SecretAnswered({ request, refusal }))
        )
      ]

export const Chat = Html.component({
  name: "Chat",
  props: Placed,
  model: Model,
  message: Message,
  reads: { live: LiveRead }
}).make({
  init: () => ({ draft: "", open: [], refused: {} }),
  update: {
    Typed: ($, { text }) => $.evolve({ draft: text }),
    DraftSent: ($) => {
      const text = $.model.draft.trim()
      const cleared = $.evolve({ draft: "" })

      return text === "" ? cleared : cleared.run(ran(asked(send, { text })))
    },
    Toggled: ($, { key }) => $.evolve({ open: (open) => toggled(open, key) }),
    Answered: ($, { question, answer }) => {
      const session = chatSession($.reads.live)

      return session === null
        ? $
        : $.run(ran(asked(answerQuestion, { session: SessionId.make(session), question, answer })))
    },
    SecretGiven: ($, given) =>
      $.run(...storeSecret({ session: chatSession($.reads.live), request: given.request, value: given.value })),
    SecretAnswered: ($, { request, refusal }) => $.evolve({ refused: (all) => ({ ...all, [request]: refusal }) }),
    Asked: ($, request) => $.run(ran(request))
  },
  subscriptions: () => [promptFollowed],
  view: (h, model) => {
    const state = h.reads.live
    const row = { state, model }

    return h.section
      .class("stage-area chat")
      .attr("aria-label", heading(state))
      .children(
        h.h2.class("visually-hidden").children(heading(state)),
        h.div.class("chat-body").children(
          h.div
            .class("chat-thread")
            .attrs({ role: "log", "aria-label": "Messages", tabindex: "0" })
            .children(h.div.class("chat-items").children(chatItems(state).map((item) => ChatRow(h, item, row)))),
          h.div.class("chat-rail").children(
            MessageRail(h, {
              items: prompts(state),
              active: state.viewer.prompt,
              onJump: (key) => Message.Asked(asked(pickPrompt, { key }))
            })
          )
        ),
        Composer(h, { state, draft: model.draft })
      )
  }
})

export const chat = register("storm/chat", Chat)
