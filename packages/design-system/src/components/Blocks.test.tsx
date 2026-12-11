import { expect, it } from "@effect/vitest"
import { fireEvent } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { UiState, View } from "spar"
import * as Testing from "spar/testing"
import { recordClicks } from "../test/Clicks.ts"
import { DiffBlock, PlanBlock, QuestionBlock, SecretBlock, TermLines, ToolCard } from "./Blocks.tsx"
import { MessageRail } from "./Rail.tsx"

const boss = { _tag: "Sprite", sprite: "cut", who: "storm-lead" } as const

const DiffExample = () => (
  <DiffBlock
    file="src/Queue.ts"
    lines={[
      { kind: "hunk", text: "@@ -1,3 +1,4 @@" },
      { kind: "same", text: "const a = 1" },
      { kind: "del", text: "const b = 2" },
      { kind: "add", text: "const b = 3" },
      { kind: "add", text: "const c = 4" }
    ]}
  />
)

const PlanExample = () => (
  <PlanBlock
    title="Queue node"
    items={[
      { done: true, text: "Enqueue as facts" },
      { done: false, text: "Take once" },
      { done: false, text: "Hold by taker" }
    ]}
  />
)

it.live("a diff block counts its own added and removed lines", () =>
  Effect.gen(function* () {
    yield* Testing.mount(DiffExample)
    const diff = yield* Testing.find("region", "Diff of src/Queue.ts")
    expect(diff.querySelector(".add-n")?.textContent).toBe("+2")
    expect(diff.querySelector(".del-n")?.textContent).toBe("-1")
  }).pipe(Effect.scoped)
)

it.live("a plan block says how many of its steps are done", () =>
  Effect.gen(function* () {
    yield* Testing.mount(PlanExample)
    yield* Testing.findText("1 of 3")
  }).pipe(Effect.scoped)
)

it.live("a tool card shows its output only while open, and its head toggles it", () =>
  Effect.gen(function* () {
    const Example = Effect.fn("Example")(
      function* () {
        const open = yield* UiState.make("open", Schema.Boolean, false)

        return { open: UiState.value(open), onToggle: UiState.update(open, (now: boolean) => !now) }
      },
      Effect.map(
        View.of((props) => (
          <ToolCard tool="Bash" summary="bun run check" state="done" open={props.open} onToggle={props.onToggle}>
            <TermLines lines={[{ tone: "ok", text: "pass" }]} />
          </ToolCard>
        ))
      )
    )

    yield* Testing.mount(Example)
    const head = yield* Testing.find("button", "Bash bun run check done")
    expect(head.getAttribute("aria-expanded")).toBe("false")
    expect(document.querySelector(".tool-out")?.hasAttribute("hidden")).toBe(true)
    head.click()
    yield* Testing.eventually(() => expect(head.getAttribute("aria-expanded")).toBe("true"))
    expect(document.querySelector(".tool-out")?.hasAttribute("hidden")).toBe(false)
  }).pipe(Effect.scoped)
)

it.live("a question reports the option picked, and once answered shows the answer instead of the options", () =>
  Effect.gen(function* () {
    const Example = Effect.fn("Example")(
      function* () {
        const answer = yield* UiState.make("answer", Schema.NullOr(Schema.String), null)

        return { answer: UiState.value(answer), onAnswer: (option: string) => UiState.set(answer, option) }
      },
      Effect.map(
        View.of((props) => (
          <QuestionBlock
            face={boss}
            who="storm-lead"
            question="Merge now?"
            options={["Yes", "Later"]}
            answer={props.answer}
            armed={false}
            onAnswer={props.onAnswer}
          />
        ))
      )
    )

    yield* Testing.mount(Example)
    yield* Testing.click("button", "Later")
    yield* Testing.eventually(() => expect(document.querySelector(".answered b")?.textContent).toBe("Later"))
    expect(document.querySelector(".opts")?.hasAttribute("hidden")).toBe(true)
  }).pipe(Effect.scoped)
)

it.live("a secret request hands over what was typed and, once stored, never shows it again", () =>
  Effect.gen(function* () {
    const { note, after } = yield* recordClicks

    const Example = Effect.fn("Example")(
      function* () {
        const stored = yield* UiState.make("stored", Schema.Boolean, false)

        return { stored: UiState.value(stored), onStore: (secret: string) => [note(secret), UiState.set(stored, true)] }
      },
      Effect.map(
        View.of((props) => (
          <SecretBlock
            face={boss}
            who="storm-lead"
            request="needs the Gitea token"
            name="GITEA_TOKEN"
            path="shared/gitea/token"
            stored={props.stored}
            onStore={props.onStore}
          />
        ))
      )
    )

    yield* Testing.mount(Example)
    const input = yield* Effect.fromNullishOr(document.querySelector("input[name=secret]"))
    fireEvent.input(input, { target: { value: "s3cret" } })
    yield* Testing.click("button", "Store it")
    const handed = yield* after(1)
    expect(handed).toEqual(["s3cret"])
    yield* Testing.eventually(() =>
      expect(document.querySelector("form.secret-row")?.hasAttribute("hidden")).toBe(true)
    )
    yield* Testing.eventually(() => expect(document.querySelector(".stored")?.hasAttribute("hidden")).toBe(false))
    expect(document.querySelector(".stored")?.textContent).not.toContain("s3cret")
    expect(input instanceof HTMLInputElement ? input.value : "missing").toBe("")
    expect(document.body.innerHTML).not.toContain("s3cret")
  }).pipe(Effect.scoped)
)

it.live("the rail marks the latest message by default and reports which message was picked", () =>
  Effect.gen(function* () {
    const { note, after } = yield* recordClicks
    const items = Array.from({ length: 30 }, (_, at) => ({ id: `m${at}`, label: `prompt ${at}`, reply: "" }))
    const Example = () => <MessageRail items={items} active={null} onJump={note} />
    yield* Testing.mount(Example)
    const rail = yield* Testing.find("navigation", "Your messages")
    expect(rail.querySelectorAll(".rail-tick")).toHaveLength(20)
    const latest = yield* Testing.find("button", "Message 30 of 30: prompt 29")
    expect(latest.getAttribute("aria-current")).toBe("true")
    yield* Testing.click("button", "Message 1 of 30: prompt 0")
    const picked = yield* after(1)
    expect(picked).toEqual(["m0"])
  }).pipe(Effect.scoped)
)
