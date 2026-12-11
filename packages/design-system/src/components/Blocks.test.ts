import { describe, expect, it } from "@effect/vitest"
import { Effect, Redacted } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { example, noted, toggled } from "../test/Example.ts"
import { DiffBlock, PlanBlock, QuestionBlock, SecretBlock, TermLines, ToolCard } from "./Blocks.ts"
import { MessageRail } from "./Rail.ts"

const boss = { _tag: "Sprite", sprite: "cut", who: "storm-lead" } as const

const Diff = example((h) =>
  DiffBlock(h, {
    file: "src/Queue.ts",
    lines: [
      { kind: "hunk", text: "@@ -1,3 +1,4 @@" },
      { kind: "same", text: "const a = 1" },
      { kind: "del", text: "const b = 2" },
      { kind: "add", text: "const b = 3" },
      { kind: "add", text: "const c = 4" }
    ]
  })
)

const Plan = example((h) =>
  PlanBlock(h, {
    title: "Queue node",
    items: [
      { done: true, text: "Enqueue as facts" },
      { done: false, text: "Take once" },
      { done: false, text: "Hold by taker" }
    ]
  })
)

const Tool = example((h, model) =>
  ToolCard(h, {
    tool: "Bash",
    summary: "bun run check",
    state: "done",
    open: model.on,
    onToggle: toggled,
    children: TermLines(h, { lines: [{ tone: "ok", text: "pass" }] })
  })
)

const Question = example((h, model) =>
  QuestionBlock(h, {
    face: boss,
    who: "storm-lead",
    question: "Merge now?",
    options: ["Yes", "Later"],
    answer: model.noted.at(-1) ?? null,
    armed: false,
    onAnswer: noted
  })
)

const Secret = example((h, model) =>
  SecretBlock(h, {
    face: boss,
    who: "storm-lead",
    request: "needs the Gitea token",
    name: "GITEA_TOKEN",
    path: "shared/gitea/token",
    stored: model.noted.length > 0,
    onStore: (secret) => noted(Redacted.value(secret))
  })
)

const items = Array.from({ length: 30 }, (_, at) => ({ id: `m${at}`, label: `prompt ${at}`, reply: "" }))

const Rail = example((h) => MessageRail(h, { items, active: null, onJump: noted }))

const testing = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()))

describe("message blocks", () => {
  it.effect("a diff block counts its own added and removed lines", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Diff, {})
        const diff = HtmlLocator.role("region", { name: "Diff of src/Queue.ts" })
        yield* play.expect(Locator.inside(diff, Locator.className("add-n"))).toHaveText("+2")
        yield* play.expect(Locator.inside(diff, Locator.className("del-n"))).toHaveText("-1")
      })
    )
  )

  it.effect("a plan block says how many of its steps are done", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Plan, {})
        yield* play.expect(Locator.text("1 of 3")).toExist()
      })
    )
  )

  it.effect("a tool card shows its output only while open, and its head toggles it", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Tool, {})
        const head = HtmlLocator.role("button", { name: /^Bash/ })
        yield* play.expect(head).toHaveAttribute("aria-expanded", "false")
        yield* play.expect(Locator.className("tool-out")).toHaveAttribute("hidden", "")
        yield* play.click(head)
        yield* play.expect(head).toHaveAttribute("aria-expanded", "true")
        yield* play.expect(Locator.className("tool-out")).toHaveAttribute("hidden", false)
      })
    )
  )

  it.effect("a question reports the option picked, and once answered shows the answer instead of the options", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Question, {})
        yield* play.click(HtmlLocator.role("button", { name: "Later" }))
        yield* play.expect(Locator.inside(Locator.className("answered"), Locator.tag("b"))).toHaveText("Later")
        yield* play.expect(Locator.className("opts")).toHaveAttribute("hidden", "")
      })
    )
  )

  it.effect("a secret request hands over what was typed and, once stored, never shows it again", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Secret, {})
        yield* play.expect(HtmlLocator.label("GITEA_TOKEN")).toHaveAttribute("type", "password")
        yield* play.fire(Locator.className("secret-row"), "submit", {
          fields: { secret: "s3cret" },
          entries: [["secret", "s3cret"]]
        })
        expect(play.root.model()?.noted).toEqual(["s3cret"])
        yield* play.expect(Locator.className("secret-row")).toHaveCount(0)
        yield* play.expect(Locator.className("stored")).toHaveAttribute("hidden", false)
        expect(play.root.text()).not.toContain("s3cret")
      })
    )
  )

  it.effect("the rail marks the latest message by default and reports which message was picked", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Rail, {})
        yield* play
          .expect(
            Locator.inside(HtmlLocator.role("navigation", { name: "Your messages" }), Locator.className("rail-tick"))
          )
          .toHaveCount(20)
        yield* play
          .expect(HtmlLocator.role("button", { name: "Message 30 of 30: prompt 29" }))
          .toHaveAttribute("aria-current", "true")
        yield* play.click(HtmlLocator.role("button", { name: "Message 1 of 30: prompt 0" }))
        expect(play.root.model()?.noted).toEqual(["m0"])
      })
    )
  )
})
