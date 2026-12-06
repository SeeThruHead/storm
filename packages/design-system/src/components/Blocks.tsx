import { Effect, Predicate, Schema } from "effect"
import { Events, For, Props, Reactive, View, compose, withHandlers, withProps } from "spar"
import type { Action } from "spar"
import { Content } from "../content.ts"
import { Live, liveMap } from "../live.ts"
import { Avatar, Face } from "./Avatar.tsx"

const numbered = <A,>(rows: ReadonlyArray<A>) => rows.map((row, at) => ({ ...row, at }))

export const Block = View.make("Block", { label: Schema.String, children: Content }, ({ label, children }) => (
  <section class="blk" aria-label={label}>
    {children}
  </section>
))

export const BlockHead = View.make("BlockHead", { children: Content }, ({ children }) => (
  <div class="blk-head">{children}</div>
))

export const Pill = View.make("Pill", { children: Content }, ({ children }) => <span class="pill">{children}</span>)

export const TermTone = Schema.Literals(["plain", "dim", "ok", "bad", "warn"])

export const TermLine = Schema.Struct({ tone: TermTone, text: Schema.String })

export type TermLine = typeof TermLine.Type

export const TermLines = compose(
  withProps({ lines: Schema.Array(TermLine) }),
  withHandlers((props: { readonly lines: ReadonlyArray<TermLine> }) => ({ rows: numbered(props.lines) }))
)((props) => (
  <pre class="code term-code" tabIndex={0}>
    <For each={props.rows} by={(row) => row.at}>
      {(row) => (
        <span class="term-line" data-tone={Reactive.map(row, (now) => now.tone)}>
          {Reactive.map(row, (now) => now.text)}
        </span>
      )}
    </For>
  </pre>
))

export const ToolState = Schema.Literals(["running", "done", "failed"])

export const ToolCard = View.make(
  "ToolCard",
  {
    tool: Schema.String,
    summary: Live(Schema.String),
    state: Live(ToolState),
    open: Live(Schema.Boolean),
    onToggle: Props.Action,
    children: Content
  },
  ({ tool, summary, state, open, onToggle, children }) => (
    <section class="blk" aria-label={`${tool} tool`}>
      <button type="button" class="blk-head" aria-expanded={liveMap(open, String)} onClick={onToggle}>
        <span class="chev" aria-hidden="true">
          ›
        </span>
        <Pill>{tool}</Pill>
        <span class="grow mono">{summary}</span>
        <span class="tool-state" data-state={state}>
          {state}
        </span>
      </button>
      <div class="tool-out" hidden={liveMap(open, (now) => !now)}>
        {children}
      </div>
    </section>
  )
)

export const DiffKind = Schema.Literals(["add", "del", "same", "hunk"])

export type DiffKind = typeof DiffKind.Type

export const DiffLine = Schema.Struct({ kind: DiffKind, text: Schema.String })

export type DiffLine = typeof DiffLine.Type

const sign: Readonly<Record<DiffKind, string>> = { add: "+", del: "-", same: " ", hunk: " " }

const counted = (lines: ReadonlyArray<DiffLine>, kind: DiffKind): number =>
  lines.filter((line) => line.kind === kind).length

export const DiffBlock = compose(
  withProps({ file: Schema.String, lines: Schema.Array(DiffLine) }),
  withHandlers((props: { readonly lines: ReadonlyArray<DiffLine> }) => ({
    rows: numbered(props.lines),
    added: `+${counted(props.lines, "add")}`,
    removed: `-${counted(props.lines, "del")}`
  }))
)((props) => (
  <Block label={`Diff of ${props.file}`}>
    <BlockHead>
      <Pill>diff</Pill>
      <span class="grow mono">{props.file}</span>
      <span class="add-n">{props.added}</span>
      <span class="del-n">{props.removed}</span>
    </BlockHead>
    <pre class="code" tabIndex={0}>
      <For each={props.rows} by={(row) => row.at}>
        {(row) => (
          <span class="dl" data-kind={Reactive.map(row, (now) => now.kind)}>
            <span class="sig" aria-hidden="true">
              {Reactive.map(row, (now) => sign[now.kind])}
            </span>
            {Reactive.map(row, (now) => now.text)}
          </span>
        )}
      </For>
    </pre>
  </Block>
))

export const PlanItem = Schema.Struct({ done: Schema.Boolean, text: Schema.String })

export type PlanItem = typeof PlanItem.Type

const CheckMark = View.make("CheckMark", {}, () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
  </svg>
))

const PlanStep = View.make("PlanStep", { done: Live(Schema.Boolean), text: Live(Schema.String) }, ({ done, text }) => (
  <li data-done={liveMap(done, String)}>
    <span class="tick" data-on={liveMap(done, String)}>
      <span class="tick-mark" hidden={liveMap(done, (now) => !now)}>
        <CheckMark />
      </span>
      <span class="visually-hidden">{liveMap(done, (now) => (now ? "done" : "to do"))}</span>
    </span>
    {text}
  </li>
))

export const PlanBlock = compose(
  withProps({ title: Schema.String, items: Schema.Array(PlanItem) }),
  withHandlers((props: { readonly items: ReadonlyArray<PlanItem> }) => ({
    rows: numbered(props.items),
    progress: `${props.items.filter((item) => item.done).length} of ${props.items.length}`
  }))
)((props) => (
  <Block label={`Plan: ${props.title}`}>
    <BlockHead>
      <Pill>plan</Pill>
      <span class="grow">{props.title}</span>
      <span class="muted mono">{props.progress}</span>
    </BlockHead>
    <ul class="todo">
      <For each={props.rows} by={(row) => row.at}>
        {(row) => <PlanStep done={Reactive.map(row, (now) => now.done)} text={Reactive.map(row, (now) => now.text)} />}
      </For>
    </ul>
  </Block>
))

const AskLine = View.make(
  "AskLine",
  { face: Face, who: Schema.String, children: Content },
  ({ face, who, children }) => (
    <div class="ask-q">
      <Avatar face={face} size={20} />
      <span>
        <b class="strong">{who}</b> {children}
      </span>
    </div>
  )
)

export const QuestionBlock = compose(
  withProps({
    face: Face,
    who: Schema.String,
    question: Schema.String,
    options: Schema.Array(Schema.String),
    answer: Props.Reactive(Schema.NullOr(Schema.String)),
    armed: Props.Reactive(Schema.Boolean),
    onAnswer: Props.Callback(Schema.String)
  }),
  withHandlers((props: { readonly options: ReadonlyArray<string> }) => ({
    rows: props.options.map((option, at) => ({ option, at, number: String(at + 1) }))
  }))
)((props) => (
  <section class="blk ask" aria-label={`Question from ${props.who}`} data-armed={Reactive.map(props.armed, String)}>
    <AskLine face={props.face} who={props.who}>
      asks: {props.question}
    </AskLine>
    <p class="muted answered" hidden={Reactive.map(props.answer, (now) => now === null)}>
      You answered <b class="strong">{Reactive.map(props.answer, (now) => now ?? "")}</b>.
    </p>
    <div class="opts" hidden={Reactive.map(props.answer, (now) => now !== null)}>
      <For each={props.rows} by={(row) => row.option}>
        {(row, option) => (
          <button
            type="button"
            class={Reactive.map(row, (now) => (now.at === 0 ? "btn primary" : "btn"))}
            onClick={props.onAnswer(option)}
          >
            <kbd hidden={Reactive.map(props.armed, (now) => !now)}>{Reactive.map(row, (now) => now.number)}</kbd>
            {option}
          </button>
        )}
      </For>
    </div>
  </section>
))

const LockMark = View.make("LockMark", {}, () => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
    <path d="M5.5 7V5a2.5 2.5 0 015 0v2" fill="none" stroke="currentColor" stroke-width="1.6" />
  </svg>
))

const typedSecret = (form: HTMLFormElement): string => {
  const value = new FormData(form).get("secret")
  return Predicate.isString(value) ? value : ""
}

const handedOver = (form: HTMLFormElement, onStore: (secret: string) => Action) => {
  const secret = typedSecret(form)
  return [Effect.sync(() => form.reset()), onStore(secret)]
}

export const SecretBlock = View.make(
  "SecretBlock",
  {
    face: Face,
    who: Schema.String,
    request: Schema.String,
    name: Schema.String,
    path: Schema.String,
    stored: Live(Schema.Boolean),
    onStore: Props.Callback(Schema.String)
  },
  ({ face, who, request, name, path, stored, onStore }) => (
    <section class="blk ask" aria-label={`Secret request from ${who}`}>
      <AskLine face={face} who={who}>
        {request}
      </AskLine>
      <p class="stored" hidden={liveMap(stored, (now) => !now)}>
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
  )
)

export const ImageBlock = View.make(
  "ImageBlock",
  { caption: Schema.String, onOpen: Props.Action, children: Content },
  ({ caption, onOpen, children }) => (
    <figure class="img-blk">
      <button type="button" class="img-btn" aria-label={`Open ${caption} full size`} onClick={onOpen}>
        {children}
      </button>
      <figcaption class="img-cap">{caption}</figcaption>
    </figure>
  )
)
