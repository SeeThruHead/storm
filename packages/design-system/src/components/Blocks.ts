import { Redacted, Schema } from "effect"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { flag, hiddenUnless } from "../aria.ts"
import { Avatar } from "./Avatar.ts"
import type { Face } from "./Avatar.ts"

type Holding<M, R> = { readonly children: View.Input<M, R> }

const numbered = <A>(rows: ReadonlyArray<A>) => rows.map((row, at) => ({ ...row, at }))

export const Block = <M, R = never>(h: Html.H<M>, { label, children }: Holding<M, R> & { readonly label: string }) =>
  h.section.class("blk").attr("aria-label", label).children(children)

export const BlockHead = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) =>
  h.div.class("blk-head").children(children)

export const Pill = <M, R = never>(h: Html.H<M>, { children }: Holding<M, R>) => h.span.class("pill").children(children)

export const TermTone = Schema.Literals(["plain", "dim", "ok", "bad", "warn"])

export const TermLine = Schema.Struct({ tone: TermTone, text: Schema.String })

export type TermLine = typeof TermLine.Type

export const TermLines = <M>(h: Html.H<M>, { lines }: { readonly lines: ReadonlyArray<TermLine> }) =>
  h.pre
    .class("code term-code")
    .attr("tabindex", "0")
    .children(
      numbered(lines).map((row) =>
        h.span.key(String(row.at)).class("term-line").attr("data-tone", row.tone).children(row.text)
      )
    )

export const ToolState = Schema.Literals(["running", "done", "failed"])

export type ToolState = typeof ToolState.Type

export const ToolCard = <M, R = never>(
  h: Html.H<M>,
  props: Holding<M, R> & {
    readonly tool: string
    readonly summary: string
    readonly state: ToolState
    readonly open: boolean
    readonly onToggle: M
  }
) =>
  h.section
    .class("blk")
    .attr("aria-label", `${props.tool} tool`)
    .children(
      h.button
        .class("blk-head")
        .attrs({ type: "button", "aria-expanded": flag(props.open) })
        .on("click", props.onToggle)
        .children(
          h.span.class("chev").attr("aria-hidden", "true").children("›"),
          Pill(h, { children: props.tool }),
          h.span.class("grow mono").children(props.summary),
          h.span.class("tool-state").attr("data-state", props.state).children(props.state)
        ),
      h.div.class("tool-out").attr("hidden", hiddenUnless(props.open)).children(props.children)
    )

export const DiffKind = Schema.Literals(["add", "del", "same", "hunk"])

export type DiffKind = typeof DiffKind.Type

export const DiffLine = Schema.Struct({ kind: DiffKind, text: Schema.String })

export type DiffLine = typeof DiffLine.Type

const sign: Readonly<Record<DiffKind, string>> = { add: "+", del: "-", same: " ", hunk: " " }

const counted = (lines: ReadonlyArray<DiffLine>, kind: DiffKind): number =>
  lines.filter((line) => line.kind === kind).length

export const DiffBlock = <M>(
  h: Html.H<M>,
  { file, lines }: { readonly file: string; readonly lines: ReadonlyArray<DiffLine> }
) =>
  Block(h, {
    label: `Diff of ${file}`,
    children: [
      BlockHead(h, {
        children: [
          Pill(h, { children: "diff" }),
          h.span.class("grow mono").children(file),
          h.span.class("add-n").children(`+${counted(lines, "add")}`),
          h.span.class("del-n").children(`-${counted(lines, "del")}`)
        ]
      }),
      h.pre
        .class("code")
        .attr("tabindex", "0")
        .children(
          numbered(lines).map((row) =>
            h.span
              .key(String(row.at))
              .class("dl")
              .attr("data-kind", row.kind)
              .children(h.span.class("sig").attr("aria-hidden", "true").children(sign[row.kind]), row.text)
          )
        )
    ]
  })

export const PlanItem = Schema.Struct({ done: Schema.Boolean, text: Schema.String })

export type PlanItem = typeof PlanItem.Type

const CheckMark = <M>(h: Html.H<M>) =>
  h.svg.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true" }).children(
    h.path.attrs({
      d: "M3.5 8.5l3 3 6-7",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round"
    })
  )

const PlanRow = <M>(h: Html.H<M>, row: PlanItem & { readonly at: number }) =>
  h.li
    .key(String(row.at))
    .attr("data-done", flag(row.done))
    .children(
      h.span
        .class("tick")
        .attr("data-on", flag(row.done))
        .children(
          h.span.class("tick-mark").attr("hidden", hiddenUnless(row.done)).children(CheckMark(h)),
          h.span.class("visually-hidden").children(row.done ? "done" : "to do")
        ),
      row.text
    )

export const PlanBlock = <M>(
  h: Html.H<M>,
  { title, items }: { readonly title: string; readonly items: ReadonlyArray<PlanItem> }
) =>
  Block(h, {
    label: `Plan: ${title}`,
    children: [
      BlockHead(h, {
        children: [
          Pill(h, { children: "plan" }),
          h.span.class("grow").children(title),
          h.span.class("muted mono").children(`${items.filter((item) => item.done).length} of ${items.length}`)
        ]
      }),
      h.ul.class("todo").children(numbered(items).map((row) => PlanRow(h, row)))
    ]
  })

const AskLine = <M, R = never>(
  h: Html.H<M>,
  { face, who, children }: Holding<M, R> & { readonly face: Face; readonly who: string }
) =>
  h.div
    .class("ask-q")
    .children(Avatar(h, { face, size: 20 }), h.span.children(h.b.class("strong").children(who), " ", children))

const choicesOf = (options: ReadonlyArray<string>) => options.map((option, at) => ({ option, number: String(at + 1) }))

const askHint = (options: ReadonlyArray<string>): string =>
  `Reply in the chat to answer${options.length > 0 ? ", or pick one:" : "."}`

export const QuestionBlock = <M>(
  h: Html.H<M>,
  props: {
    readonly face: Face
    readonly who: string
    readonly question: string
    readonly options: ReadonlyArray<string>
    readonly answer: string | null
    readonly armed: boolean
    readonly onAnswer: (option: string) => M
  }
) => {
  const answered = props.answer !== null
  const offersChoices = !answered && props.options.length > 0

  return h.section
    .class("blk ask")
    .attrs({ "aria-label": `Question from ${props.who}`, "data-armed": flag(props.armed) })
    .children(
      AskLine(h, { face: props.face, who: props.who, children: ["asks: ", props.question] }),
      h.p
        .class("muted answered")
        .attr("hidden", hiddenUnless(answered))
        .children("You answered ", h.b.class("strong").children(props.answer ?? ""), "."),
      h.p.class("muted ask-hint").attr("hidden", hiddenUnless(!answered)).children(askHint(props.options)),
      h.div
        .class("opts")
        .attr("hidden", hiddenUnless(offersChoices))
        .children(
          choicesOf(props.options).map((row) =>
            h.button
              .key(row.option)
              .class("btn")
              .attr("type", "button")
              .on("click", props.onAnswer(row.option))
              .children(h.kbd.attr("hidden", hiddenUnless(props.armed)).children(row.number), row.option)
          )
        )
    )
}

const LockMark = <M>(h: Html.H<M>) =>
  h.svg
    .attrs({ viewBox: "0 0 16 16", "aria-hidden": "true" })
    .children(
      h.rect.attrs({ x: "3", y: "7", width: "10", height: "7", rx: "1.5", fill: "currentColor" }),
      h.path.attrs({ d: "M5.5 7V5a2.5 2.5 0 015 0v2", fill: "none", stroke: "currentColor", "stroke-width": "1.6" })
    )

const SecretForm = <M>(
  h: Html.H<M>,
  { name, onStore }: { readonly name: string; readonly onStore: (secret: Redacted.Redacted) => M }
) =>
  h.form
    .class("secret-row")
    .on("submit", ({ fields }) => onStore(Redacted.make(fields["secret"] ?? "")))
    .children(
      h.input.attrs({ type: "password", name: "secret", autocomplete: "off", placeholder: name, "aria-label": name }),
      h.button.class("btn primary").attr("type", "submit").children("Store it")
    )

export const SecretBlock = <M>(
  h: Html.H<M>,
  props: {
    readonly face: Face
    readonly who: string
    readonly request: string
    readonly name: string
    readonly path: string
    readonly stored: boolean
    readonly onStore: (secret: Redacted.Redacted) => M
  }
) =>
  h.section
    .class("blk ask")
    .attr("aria-label", `Secret request from ${props.who}`)
    .children(
      AskLine(h, { face: props.face, who: props.who, children: props.request }),
      h.p
        .class("stored")
        .attr("hidden", hiddenUnless(props.stored))
        .children(
          LockMark(h),
          h.span.children(
            props.name,
            " stored in OpenBao at ",
            h.span.class("mono").children(props.path),
            ". It is never shown again."
          )
        ),
      props.stored ? null : SecretForm(h, { name: props.name, onStore: props.onStore })
    )

export const ImageBlock = <M, R = never>(
  h: Html.H<M>,
  { caption, onOpen, children }: Holding<M, R> & { readonly caption: string; readonly onOpen: M }
) =>
  h.figure.class("img-blk").children(
    h.button
      .class("img-btn")
      .attrs({ type: "button", "aria-label": `Open ${caption} full size` })
      .on("click", onOpen)
      .children(children),
    h.figcaption.class("img-cap").children(caption)
  )
