import { describe, expect, it } from "@effect/vitest"
import { Effect, Ref } from "effect"
import { Reactive, compose, withProps } from "spar"
import * as Testing from "spar/testing"
import { faces, kindChoices } from "../samples.ts"
import { Avatar } from "./Avatar.tsx"
import { Chip } from "./Chip.tsx"
import { FilterChips } from "./FilterChips.tsx"
import { SliceEntry, SliceNow, SliceRoll, SliceTop } from "./SliceEntry.tsx"
import { CardDoing, CardText, CardTop, CardWork, Machine, Server, Stage, TeamCard } from "./TeamCard.tsx"

const record = Effect.gen(function* () {
  const seen = yield* Ref.make<ReadonlyArray<string>>([])
  const note = (what: string) => Ref.update(seen, (all) => [...all, what])
  const settled = (count: number) =>
    Ref.get(seen).pipe(Effect.repeat({ until: (all) => all.length >= count }), Effect.timeout("1 second"))
  return { note, settled }
})

const buttonHolding = (text: string) =>
  Effect.flatMap(Testing.findText(text), (found) => Effect.fromNullishOr(found.closest("button")))

describe("navigation pieces", () => {
  it.live("a sidebar entry says which slice it is, whether it is the current one, and reports a click", () =>
    Effect.gen(function* () {
      const { note, settled } = yield* record
      const Example = compose(withProps({}))(() => (
        <nav aria-label="Slices">
          <SliceEntry current={true} onSelect={note("storm")}>
            <Avatar face={faces.stormSlice} size={32} />
            <SliceTop name="Storm" />
            <SliceRoll state="working">3 running</SliceRoll>
            <SliceNow>STHDEV, Mac mini</SliceNow>
          </SliceEntry>
          <SliceEntry current={false} onSelect={note("homelab")}>
            <Avatar face={faces.homelab} size={32} />
            <SliceTop name="Homelab" />
            <SliceRoll state="asleep">0 running</SliceRoll>
            <SliceNow>ubuntu-docker</SliceNow>
          </SliceEntry>
        </nav>
      ))
      yield* Testing.mount(Example)
      const storm = yield* buttonHolding("Storm")
      const homelab = yield* buttonHolding("Homelab")
      expect(storm.getAttribute("aria-current")).toBe("true")
      expect(homelab.getAttribute("aria-current")).toBe("false")
      homelab.click()
      const picked = yield* settled(1)
      expect(picked).toEqual(["homelab"])
    }).pipe(Effect.scoped)
  )

  it.live("a team card names its agent, says what it is doing in words, and toggles as picked", () =>
    Effect.gen(function* () {
      const { note, settled } = yield* record
      const Example = compose(withProps({}))(() => (
        <TeamCard picked={false} onPick={note("worker")}>
          <Avatar face={faces.worker} size={32} />
          <CardTop name="storm-worker-1" time="12m" />
          <CardDoing state="unreachable">Lost the machine</CardDoing>
          <CardWork>
            <Machine name="STHDEV" offline={true} />
            <Stage tone="failed">checks failed</Stage>
            <Server port={4310} />
            <CardText>PR 3 sk/client-design-system</CardText>
          </CardWork>
        </TeamCard>
      ))
      yield* Testing.mount(Example)
      const card = yield* buttonHolding("storm-worker-1")
      expect(card.getAttribute("aria-pressed")).toBe("false")
      expect(card.textContent).toContain("unreachableLost the machine")
      expect(card.textContent).toContain("checks failed:4310PR 3")
      card.click()
      const picked = yield* settled(1)
      expect(picked).toEqual(["worker"])
    }).pipe(Effect.scoped)
  )

  it.live("filter chips mark the current choice and report the one picked", () =>
    Effect.gen(function* () {
      const { note, settled } = yield* record
      const Example = compose(withProps({}))(() => (
        <FilterChips
          label="Kind"
          choices={Reactive.succeed(kindChoices)}
          current={Reactive.succeed("all")}
          onPick={note}
        />
      ))
      yield* Testing.mount(Example)
      yield* Testing.find("group", "Kind")
      const all = yield* Testing.find("button", "All")
      const tools = yield* Testing.find("button", "Tool calls")
      expect([all.getAttribute("aria-pressed"), tools.getAttribute("aria-pressed")]).toEqual(["true", "false"])
      tools.click()
      const picked = yield* settled(1)
      expect(picked).toEqual(["tools"])
    }).pipe(Effect.scoped)
  )

  it.live("a chip carries its tone for the stylesheet", () =>
    Effect.gen(function* () {
      const Example = compose(withProps({}))(() => <Chip tone="blocked">blocked</Chip>)
      yield* Testing.mount(Example)
      const chip = yield* Testing.findText("blocked")
      expect(chip.dataset["tone"]).toBe("blocked")
    }).pipe(Effect.scoped)
  )
})
