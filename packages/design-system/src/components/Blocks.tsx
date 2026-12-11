import { Effect, Predicate, Schema } from "effect"
import { Events, Props } from "spar"
import type { Action } from "spar"
import { Content } from "../content.ts"
import { Avatar, Face } from "./Avatar.tsx"

const numbered = <A,>(rows: ReadonlyArray<A>) => rows.map((row, at) => ({ ...row, at }))

export const Block = Props.view({ label: Schema.String, children: Content })(({ label, children }) => (
  <section class="blk" aria-label={label}>
    {children}
  </section>
))

export const BlockHead = Props.view({ children: Content })(({ children }) => <div class="blk-head">{children}</div>)

export const Pill = Props.view({ children: Content })(({ children }) => <span class="pill">{children}</span>)

export const TermTone = Schema.Literals(["plain", "dim", "ok", "bad", "warn"])

export const TermLine = Schema.Struct({ tone: TermTone, text: Schema.String })

export type TermLine = typeof TermLine.Type

export const TermLines = Props.view({ lines: Schema.Array(TermLine) })(({ lines }) => (
  <pre class="code term-code" tabIndex={0}>
    {numbered(lines).map((row) => (
      <span key={row.at} class="term-line" data-tone={row.tone}>
        {row.text}
      </span>
    ))}
  </pre>
))

export const ToolState = Schema.Literals(["running", "done", "failed"])

export const ToolCard = Props.view({
  tool: Schema.String,
  summary: Schema.String,
  state: ToolState,
  open: Schema.Boolean,
  onToggle: Props.Action,
  children: Content
})(({ tool, summary, state, open, onToggle, children }) => (
  <section class="blk" aria-label={`${tool} tool`}>
    <button type="button" class="blk-head" aria-expanded={String(open)} onClick={onToggle}>
      <span class="chev" aria-hidden="true">
        ›
      </span>
      <Pill>{tool}</Pill>
      <span class="grow mono">{summary}</span>
      <span class="tool-state" data-state={state}>
        {state}
      </span>
    </button>
    <div class="tool-out" hidden={!open}>
      {children}
    </div>
  </section>
))

export const DiffKind = Schema.Literals(["add", "del", "same", "hunk"])

export type DiffKind = typeof DiffKind.Type

export const DiffLine = Schema.Struct({ kind: DiffKind, text: Schema.String })

export type DiffLine = typeof DiffLine.Type

const sign: Readonly<Record<DiffKind, string>> = { add: "+", del: "-", same: " ", hunk: " " }

const counted = (lines: ReadonlyArray<DiffLine>, kind: DiffKind): number =>
  lines.filter((line) => line.kind === kind).length

export const DiffBlock = Props.view({ file: Schema.String, lines: Schema.Array(DiffLine) })(({ file, lines }) => (
  <Block label={`Diff of ${file}`}>
    <BlockHead>
      <Pill>diff</Pill>
      <span class="grow mono">{file}</span>
      <span class="add-n">{`+${counted(lines, "add")}`}</span>
      <span class="del-n">{`-${counted(lines, "del")}`}</span>
    </BlockHead>
    <pre class="code" tabIndex={0}>
      {numbered(lines).map((row) => (
        <span key={row.at} class="dl" data-kind={row.kind}>
          <span class="sig" aria-hidden="true">
            {sign[row.kind]}
          </span>
          {row.text}
        </span>
      ))}
    </pre>
  </Block>
))

export const PlanItem = Schema.Struct({ done: Schema.Boolean, text: Schema.String })

export type PlanItem = typeof PlanItem.Type

const CheckMark = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
)

export const PlanBlock = Props.view({ title: Schema.String, items: Schema.Array(PlanItem) })(({ title, items }) => (
  <Block label={`Plan: ${title}`}>
    <BlockHead>
      <Pill>plan</Pill>
      <span class="grow">{title}</span>
      <span class="muted mono">{`${items.filter((item) => item.done).length} of ${items.length}`}</span>
    </BlockHead>
    <ul class="todo">
      {numbered(items).map((row) => (
        <li key={row.at} data-done={String(row.done)}>
          <span class="tick" data-on={String(row.done)}>
            <span class="tick-mark" hidden={!row.done}>
              <CheckMark />
            </span>
            <span class="visually-hidden">{row.done ? "done" : "to do"}</span>
          </span>
          {row.text}
        </li>
      ))}
    </ul>
  </Block>
))

const AskLine = Props.view({ face: Face, who: Schema.String, children: Content })(({ face, who, children }) => (
  <div class="ask-q">
    <Avatar face={face} size={20} />
    <span>
      <b class="strong">{who}</b> {children}
    </span>
  </div>
))

const choicesOf = (options: ReadonlyArray<string>) => options.map((option, at) => ({ option, number: String(at + 1) }))

export const QuestionBlock = Props.view({
  face: Face,
  who: Schema.String,
  question: Schema.String,
  options: Schema.Array(Schema.String),
  answer: Schema.NullOr(Schema.String),
  armed: Schema.Boolean,
  onAnswer: Props.Callback(Schema.String)
})(({ face, who, question, options, answer, armed, onAnswer }) => (
  <section class="blk ask" aria-label={`Question from ${who}`} data-armed={String(armed)}>
    <AskLine face={face} who={who}>
      asks: {question}
    </AskLine>
    <p class="muted answered" hidden={answer === null}>
      You answered <b class="strong">{answer ?? ""}</b>.
    </p>
    <p class="muted ask-hint" hidden={answer !== null}>
      Reply in the chat to answer{options.length > 0 ? ", or pick one:" : "."}
    </p>
    <div class="opts" hidden={answer !== null || options.length === 0}>
      {choicesOf(options).map((row) => (
        <button key={row.option} type="button" class="btn" onClick={onAnswer(row.option)}>
          <kbd hidden={!armed}>{row.number}</kbd>
          {row.option}
        </button>
      ))}
    </div>
  </section>
))

const LockMark = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
    <path d="M5.5 7V5a2.5 2.5 0 015 0v2" fill="none" stroke="currentColor" stroke-width="1.6" />
  </svg>
)

const typedSecret = (form: HTMLFormElement): string => {
  const value = new FormData(form).get("secret")

  return Predicate.isString(value) ? value : ""
}

const handedOver = (form: HTMLFormElement, onStore: (secret: string) => Action) => {
  const secret = typedSecret(form)

  return [Effect.sync(() => form.reset()), onStore(secret)]
}

export const SecretBlock = Props.view({
  face: Face,
  who: Schema.String,
  request: Schema.String,
  name: Schema.String,
  path: Schema.String,
  stored: Schema.Boolean,
  onStore: Props.Callback(Schema.String)
})(({ face, who, request, name, path, stored, onStore }) => (
  <section class="blk ask" aria-label={`Secret request from ${who}`}>
    <AskLine face={face} who={who}>
      {request}
    </AskLine>
    <p class="stored" hidden={!stored}>
      <LockMark />
      <span>
        {name} stored in OpenBao at <span class="mono">{path}</span>. It is never shown again.
      </span>
    </p>
    <form
      class="secret-row"
      hidden={stored}
      onSubmit={Events.prevent((event: SubmitEvent & { readonly currentTarget: HTMLFormElement }) =>
        handedOver(event.currentTarget, onStore)
      )}
    >
      <input type="password" name="secret" autocomplete="off" placeholder={name} aria-label={name} />
      <button type="submit" class="btn primary">
        Store it
      </button>
    </form>
  </section>
))

export const ImageBlock = Props.view({ caption: Schema.String, onOpen: Props.Action, children: Content })(
  ({ caption, onOpen, children }) => (
    <figure class="img-blk">
      <button type="button" class="img-btn" aria-label={`Open ${caption} full size`} onClick={onOpen}>
        {children}
      </button>
      <figcaption class="img-cap">{caption}</figcaption>
    </figure>
  )
)
