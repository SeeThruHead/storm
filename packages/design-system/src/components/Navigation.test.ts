import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { faces, kindChoices } from "../samples.ts"
import { example, noted } from "../test/Example.ts"
import { Avatar } from "./Avatar.ts"
import { Chip } from "./Chip.ts"
import { FilterChips } from "./FilterChips.ts"
import { SliceEntry, SliceNow, SliceRoll, SliceTop } from "./SliceEntry.ts"
import { CardDoing, CardText, CardTop, CardWork, Machine, Server, Stage, TeamCard } from "./TeamCard.ts"

const Slices = example((h) =>
  h.nav.attr("aria-label", "Slices").children(
    SliceEntry(h, {
      current: true,
      onSelect: noted("storm"),
      children: [
        Avatar(h, { face: faces.stormSlice, size: 32 }),
        SliceTop(h, { name: "Storm" }),
        SliceRoll(h, { state: "working", children: "3 running" }),
        SliceNow(h, { children: "STHDEV, Mac mini" })
      ]
    }),
    SliceEntry(h, {
      current: false,
      onSelect: noted("homelab"),
      children: [
        Avatar(h, { face: faces.homelab, size: 32 }),
        SliceTop(h, { name: "Homelab" }),
        SliceRoll(h, { state: "asleep", children: "0 running" }),
        SliceNow(h, { children: "ubuntu-docker" })
      ]
    })
  )
)

const Card = example((h) =>
  TeamCard(h, {
    picked: false,
    onPick: noted("worker"),
    children: [
      Avatar(h, { face: faces.worker, size: 32 }),
      CardTop(h, { name: "storm-worker-1", time: "12m" }),
      CardDoing(h, { state: "unreachable", children: "Lost the machine" }),
      CardWork(h, {
        children: [
          Machine(h, { name: "STHDEV", offline: true }),
          Stage(h, { tone: "failed", children: "checks failed" }),
          Server(h, { port: 4310 }),
          CardText(h, { children: "PR 3 sk/client-design-system" })
        ]
      })
    ]
  })
)

const Kinds = example((h) => FilterChips(h, { label: "Kind", choices: kindChoices, current: "all", onPick: noted }))

const Blocked = example((h) => Chip(h, { tone: "blocked", children: "blocked" }))

const buttonHolding = (text: string) => HtmlLocator.role("button", { name: new RegExp(text) })

const testing = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()))

describe("navigation pieces", () => {
  it.effect("a sidebar entry says which slice it is, whether it is the current one, and reports a click", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Slices, {})
        yield* play.expect(buttonHolding("Storm")).toHaveAttribute("aria-current", "true")
        yield* play.expect(buttonHolding("Homelab")).toHaveAttribute("aria-current", "false")
        yield* play.click(buttonHolding("Homelab"))
        expect(play.root.model()?.noted).toEqual(["homelab"])
      })
    )
  )

  it.effect("a team card names its agent, says what it is doing in words, and toggles as picked", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Card, {})
        const card = buttonHolding("storm-worker-1")
        yield* play.expect(card).toHaveAttribute("aria-pressed", "false")
        yield* play.expect(card).toHaveText(/unreachableLost the machine/)
        yield* play.expect(card).toHaveText(/checks failed:4310PR 3/)
        yield* play.click(card)
        expect(play.root.model()?.noted).toEqual(["worker"])
      })
    )
  )

  it.effect("filter chips mark the current choice and report the one picked", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Kinds, {})
        yield* play.expect(HtmlLocator.role("group", { name: "Kind" })).toExist()
        yield* play.expect(HtmlLocator.role("button", { name: "All" })).toHaveAttribute("aria-pressed", "true")
        yield* play.expect(HtmlLocator.role("button", { name: "Tool calls" })).toHaveAttribute("aria-pressed", "false")
        yield* play.click(HtmlLocator.role("button", { name: "Tool calls" }))
        expect(play.root.model()?.noted).toEqual(["tools"])
      })
    )
  )

  it.effect("a chip carries its tone for the stylesheet", () =>
    testing(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Blocked, {})
        yield* play.expect(Locator.className("chip")).toHaveAttribute("data-tone", "blocked")
      })
    )
  )
})
