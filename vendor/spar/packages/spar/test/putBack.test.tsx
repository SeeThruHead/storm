import { describe, expect, it } from "@effect/vitest"
import { fireEvent, screen } from "@testing-library/dom"
import { Effect, Option, Schema } from "effect"
import { Reactive, UiState, View } from "spar"
import * as Testing from "spar/testing"

const Kept = Schema.Struct({
  box: Schema.Boolean,
  letter: Schema.Literals(["a", "b", "c"]),
  pick: Schema.Literals(["x", "y", "z"]),
})

type Kept = typeof Kept.Type

const first: Kept = { box: false, letter: "a", pick: "x" }

const Picked = Schema.Struct({ pick: Kept.fields.pick })

const pickOf = (pick: string) =>
  Option.getOrElse(Schema.decodeUnknownOption(Picked)({ pick }), () => ({}))

const pages = new Map<string, (next: Kept) => boolean>()

const Controls = Effect.fn("Controls")(
  function* () {
    const kept = yield* UiState.make("kept", Kept, first)
    const ask = (change: Partial<Kept>) =>
      UiState.update(kept, (now) => {
        const next = { ...now, ...change }

        return pages.get("rule")?.(next) === true ? next : now
      })

    return {
      kept: UiState.value(kept),
      told: Reactive.map(kept, (now) => JSON.stringify(now)),
      ask,
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <input
          aria-label="box"
          type="checkbox"
          checked={props.kept.box}
          onChange={(event) => props.ask({ box: event.currentTarget.checked })}
        />
        <input
          aria-label="a"
          type="radio"
          name="letter"
          checked={props.kept.letter === "a"}
          onChange={() => props.ask({ letter: "a" })}
        />
        <input
          aria-label="b"
          type="radio"
          name="letter"
          checked={props.kept.letter === "b"}
          onChange={() => props.ask({ letter: "b" })}
        />
        <input
          aria-label="c"
          type="radio"
          name="letter"
          checked={props.kept.letter === "c"}
          onChange={() => props.ask({ letter: "c" })}
        />
        <select
          aria-label="pick"
          value={props.kept.pick}
          onChange={(event) => props.ask(pickOf(event.currentTarget.value))}
        >
          <option value="x">x</option>
          <option value="y">y</option>
          <option value="z">z</option>
        </select>
        <input aria-label="idle" type="checkbox" checked={true} />
        <input
          aria-label="level"
          type="range"
          min="0"
          max="9"
          value={props.kept.pick === "x" ? "3" : "5"}
        />
        <input aria-label="tint" type="color" value={props.kept.box ? "#ffffff" : "#112233"} />
        <input aria-label="words" value={props.kept.letter} />
        <input
          aria-label="switch"
          type="checkbox"
          checked={props.kept.box}
          value={props.kept.letter}
          title={props.kept.letter}
        />
        <input aria-label="other name" type="radio" name="pick" checked={props.kept.pick === "x"} />
        <form aria-label="form">
          <input
            aria-label="other form"
            type="radio"
            name="letter"
            checked={props.kept.letter === "a"}
          />
        </form>
        <dialog aria-label="dialog" open={props.kept.box} />
        <details aria-label="more" open={props.kept.box}>
          <summary>More</summary>
        </details>
        <output aria-label="told">{props.told}</output>
      </main>
    )),
  ),
)

const Move = Schema.Literals(["box", "a", "b", "c", "x", "y", "z"])

type Move = typeof Move.Type

const isPick = (move: Move): boolean => ["x", "y", "z"].includes(move)

const made = (move: Move) =>
  Effect.sync(() => {
    if (!isPick(move)) return screen.getByLabelText(move).click()

    fireEvent.change(screen.getByLabelText("pick"), { target: { value: move } })
  })

const checked = (label: string): boolean =>
  Reflect.get(screen.getByLabelText(label), "checked") === true

const shownNow = (): unknown => ({
  box: checked("box"),
  letter: ["a", "b", "c"].filter(checked).join(),
  pick: Reflect.get(screen.getByLabelText("pick"), "value"),
})

const asked = (now: Kept, move: Move): Kept => {
  if (move === "box") return { ...now, box: !now.box }
  if (move === "a" || move === "b" || move === "c") return { ...now, letter: move }

  return { ...now, pick: move }
}

const taken =
  (allows: (next: Kept) => boolean) =>
  (now: Kept, move: Move): Kept => {
    const next = asked(now, move)

    return allows(next) ? next : now
  }

const stateNow = (): unknown => JSON.parse(screen.getByLabelText("told").textContent)

const frame = Effect.callback<void>((resume) => {
  requestAnimationFrame(() => resume(Effect.void))
})

const frames = Effect.repeat(frame, { times: 2 })

describe("a control whose change an app does not take", () => {
  it.live("is put back, with the radios that moved with it", () =>
    Effect.gen(function* () {
      pages.set("rule", () => false)
      yield* Testing.mount(Controls)
      yield* Testing.find("checkbox", "box")
      yield* made("box")
      yield* made("b")
      yield* made("z")
      yield* frames
      expect(shownNow()).toEqual({ box: false, letter: "a", pick: "x" })
    }),
  )

  it.live("is left as it is when it was never bound to state", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Controls)
      yield* Testing.find("checkbox", "idle")
      yield* Effect.sync(() => screen.getByLabelText("idle").click())
      yield* frames
      expect(checked("idle")).toBe(false)
    }),
  )

  it.live("is put back when it is a slider or details", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Controls)
      yield* Testing.find("slider", "level")
      yield* Effect.sync(() => {
        fireEvent.input(screen.getByLabelText("level"), { target: { value: "8" } })
        fireEvent.change(screen.getByLabelText("tint"), { target: { value: "#abcdef" } })
        screen.getByLabelText("more").toggleAttribute("open", true)
        fireEvent(screen.getByLabelText("more"), new Event("toggle"))
      })
      expect(Reflect.get(screen.getByLabelText("level"), "value")).toBe("8")
      yield* frames
      expect(Reflect.get(screen.getByLabelText("level"), "value")).toBe("3")
      expect(Reflect.get(screen.getByLabelText("tint"), "value")).toBe("#112233")
      expect(screen.getByLabelText("more").hasAttribute("open")).toBe(false)
    }),
  )

  it.live("is put back when a slider is let go, as when it moves", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Controls)
      yield* Testing.find("slider", "level")
      yield* Effect.sync(() => {
        Reflect.set(screen.getByLabelText("level"), "value", "7")
        fireEvent(screen.getByLabelText("level"), new Event("change"))
      })
      yield* frames
      expect(Reflect.get(screen.getByLabelText("level"), "value")).toBe("3")
    }),
  )

  it.live("leaves text being typed, and what is not bound to what the user moves", () =>
    Effect.gen(function* () {
      yield* Testing.mount(Controls)
      yield* Testing.find("textbox", "words")
      yield* Effect.sync(() => {
        fireEvent.input(screen.getByLabelText("words"), { target: { value: "typed" } })
        fireEvent.change(screen.getByLabelText("words"), { target: { value: "typed" } })
        Reflect.set(screen.getByLabelText("switch"), "value", "mine")
        Reflect.set(screen.getByLabelText("switch"), "title", "mine")
        screen.getByLabelText("switch").click()
        screen.getByLabelText("dialog").toggleAttribute("open", true)
        fireEvent(screen.getByLabelText("dialog"), new Event("toggle"))
      })
      yield* frames
      expect(Reflect.get(screen.getByLabelText("words"), "value")).toBe("typed")
      expect(checked("switch")).toBe(false)
      expect(Reflect.get(screen.getByLabelText("switch"), "value")).toBe("mine")
      expect(Reflect.get(screen.getByLabelText("switch"), "title")).toBe("mine")
      expect(screen.getByLabelText("dialog").hasAttribute("open")).toBe(true)
    }),
  )

  it.live("leaves the radios of another name, and of another form", () =>
    Effect.gen(function* () {
      pages.set("rule", () => false)
      yield* Testing.mount(Controls)
      yield* Testing.find("radio", "a")
      yield* Effect.sync(() => {
        Reflect.set(screen.getByLabelText("other name"), "checked", false)
        Reflect.set(screen.getByLabelText("other form"), "checked", false)
        screen.getByLabelText("b").click()
      })
      yield* frames
      expect(checked("a")).toBe(true)
      expect([checked("other name"), checked("other form")]).toEqual([false, false])
    }),
  )

  it.live.prop(
    "shows its state after any presses, whatever an app refuses",
    [
      Schema.Array(Move).check(Schema.isMaxLength(6)),
      Schema.Array(Move).check(Schema.isMaxLength(4)),
    ],
    Effect.fnUntraced(function* ([moves, refused]) {
      const allows = (next: Kept) =>
        ![next.box ? "box" : "unticked", next.letter, next.pick].some((each) =>
          refused.some((one) => one === each),
        )

      pages.set("rule", allows)
      yield* Testing.mount(Controls)
      yield* Testing.find("checkbox", "box")
      yield* Effect.forEach(moves, (move) => Effect.andThen(made(move), frames), { discard: true })

      const expected = moves.reduce(taken(allows), first)

      expect(stateNow()).toEqual(expected)
      expect(shownNow()).toEqual(expected)
    }, Effect.scoped),
    { arbitrary: { runs: 40 } },
  )
})
