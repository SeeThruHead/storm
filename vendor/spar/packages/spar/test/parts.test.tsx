import { describe, expect, it } from "@effect/vitest"
import { fireEvent } from "@testing-library/dom"
import { Effect, Ref, Schema, SubscriptionRef } from "effect"
import { Events, Handle, Part, Reactive, Renderer, Server, UiState, View } from "spar"
import type { Action } from "spar"
import * as Testing from "spar/testing"
import { withParts } from "../src/render/internal/parts.ts"
import { isReactive } from "../src/render/internal/reactive.ts"

const noted = Ref.makeUnsafe<ReadonlyArray<string>>([])

const note = (text: string): Action => Ref.update(noted, (all) => [...all, text])

const tip = Effect.fnUntraced(function* () {
  const anchor = yield* Handle.make
  const shown = yield* UiState.make("shown", Schema.Boolean, false)

  return {
    anchor,
    trigger: Part.make({
      ref: anchor,
      "aria-describedby": Reactive.map(shown, (now) => (now ? "tip" : null)),
      onClick: [note("tip"), UiState.set(shown, true)],
      onFocus: note("focus"),
    }),
  }
})

const menu = Effect.fnUntraced(function* () {
  const anchor = yield* Handle.make

  return {
    anchor,
    trigger: Part.make({
      ref: anchor,
      "aria-describedby": "menu",
      "aria-haspopup": "menu",
      type: "button",
      title: "from the part",
      style: { top: "1px", left: "2px" },
      onClick: Events.prevent(() => note("menu")),
    }),
  }
})

const Both = Effect.fn("Both")(
  function* () {
    const first = yield* tip()
    const second = yield* menu()
    const own = yield* Handle.make

    return { first, second, own, onOwn: note("own") }
  },
  Effect.map(
    View.of((props) => (
      <button
        use={[props.first.trigger, null, props.second.trigger]}
        ref={props.own}
        class="mine"
        title="mine"
        style={{ left: "3px" }}
        aria-describedby="own"
        onClick={props.onOwn}
      >
        Both
      </button>
    )),
  ),
)

const One = Effect.fn("One")(
  function* () {
    return yield* menu()
  },
  Effect.map((props) => <a use={props.trigger}>One</a>),
)

describe("parts used on an element", () => {
  it.live("all take part: every handler runs, the element's last, and every ref attaches", () =>
    Effect.gen(function* () {
      yield* Ref.set(noted, [])
      yield* Testing.mount(Both)

      const button = yield* Testing.find("button", "Both")

      expect(button.getAttribute("aria-describedby")).toBe("menu own")
      expect(button.getAttribute("aria-haspopup")).toBe("menu")
      expect(button.className).toBe("mine")
      expect(button.title).toBe("mine")
      expect([button.style.top, button.style.left]).toEqual(["1px", "3px"])
      expect(fireEvent.click(button)).toBe(false)
      yield* Testing.eventually(() =>
        expect(button.getAttribute("aria-describedby")).toBe("tip menu own"),
      )
      expect(yield* Ref.get(noted)).toEqual(["tip", "menu", "own"])
      yield* Effect.sync(() => fireEvent.focus(button))
      expect(yield* Ref.get(noted)).toEqual(["tip", "menu", "own", "focus"])
    }),
  )

  it.live("are the element's attributes when there is one, on the page and the server", () =>
    Effect.gen(function* () {
      yield* Testing.mount(One)

      const link = yield* Testing.find("button", "One").pipe(
        Effect.catch(() => Testing.findText("One")),
      )

      expect(link.getAttribute("title")).toBe("from the part")
      expect(yield* Server.renderToString(Both, { layer: Renderer.html })).toContain(
        'aria-describedby="menu own"',
      )
    }),
  )
})

const a = Part.make({ title: "a", "data-x": "1" })

const b = Part.make({ title: "b" })

const refusedFor = (use: unknown) => {
  try {
    return String(Object.keys(withParts({ use }, "a")))
  } catch (defect) {
    return String(defect)
  }
}

const Name = Schema.Literals(["title", "data-x", "data-y", "aria-describedby", "onClick", "ref"])

const Given = Schema.Array(Schema.Struct({ name: Name, value: Schema.Literals(["a", "b", "c"]) }))

type Given = typeof Given.Type

const recordOf = (given: Given) =>
  Object.fromEntries(
    given.map(({ name, value }) => [name, name === "onClick" ? [note(value)] : value]),
  )

const partOf = (record: Readonly<Record<string, unknown>>): Part.Part => ({ "~spar/Part": record })

const plain = ["title", "data-x", "data-y"] as const

describe("what parts make together", () => {
  it("has nothing of what is left out, and refuses what is not a part", () => {
    expect(withParts({ use: null, id: "x" }, "a")).toEqual({ id: "x" })
    expect(withParts({ use: [undefined, false, [a]], id: "x" }, "a")).toEqual({
      title: "a",
      "data-x": "1",
      id: "x",
    })
    expect(refusedFor({ title: "a" })).toContain("SPAR_ATTRIBUTE_NOT_SET")
    expect(refusedFor("a")).toContain("string (a)")
    expect(refusedFor([a, 1])).toContain("SPAR_ATTRIBUTE_NOT_SET")
    expect(refusedFor(Reactive.succeed(a))).toBe("title,data-x")
  })

  it("are told apart from an input's by their Schemas, and join with it on an input", () => {
    const field = Part.forInput({ type: "hidden", value: Reactive.succeed("x") })

    expect([a, field, {}, null].map(Schema.is(Part.Part))).toEqual([true, false, false, false])
    expect([a, field, {}, null].map(Schema.is(Part.InputPart))).toEqual([false, true, false, false])
    const picker = Part.forSelect({ id: "s" })

    expect([a, field, picker, null].map(Schema.is(Part.SelectPart))).toEqual([
      false,
      false,
      true,
      false,
    ])
    expect(Schema.is(Part.Part)(picker)).toBe(false)
    expect(withParts({ use: picker }, "select")["id"]).toBe("s")
    expect(withParts({ use: [field, a] }, "input")["type"]).toBe("hidden")
    expect(withParts({ use: [field, a] }, "input")["title"]).toBe("a")
  })

  it("dies when two parts set one attribute differently, unless the element sets it", () => {
    expect(refusedFor([a, b])).toContain("SPAR_PARTS_DISAGREE")
    expect(refusedFor([a, b])).toContain("title")
    expect(withParts({ use: [a, b], title: "own" }, "a")["title"]).toBe("own")
    expect(withParts({ use: [a, a] }, "a")["title"]).toBe("a")
    expect(() =>
      withParts({ use: Part.make({ style: { top: "1px" } }), style: "top: 2px" }),
    ).toThrow("SPAR_PARTS_DISAGREE")
    expect(withParts({ use: [], style: "top: 2px" }, "a")["style"]).toBe("top: 2px")
    expect(
      withParts({ use: [Part.make({ "aria-describedby": null })], "aria-describedby": "" }),
    ).toEqual({ "aria-describedby": null })
  })

  it.prop(
    "loses no handler, ref or description, whatever is given, and agrees or dies",
    [Schema.Array(Given), Given],
    ([given, own]) => {
      const mine = recordOf(own)
      const records = given.map(recordOf)
      const all = [...records, mine]
      const valuesOf = (name: string) =>
        all.filter((record) => name in record).map((record) => record[name])
      const differing = plain.some((name) => !(name in mine) && new Set(valuesOf(name)).size > 1)
      const make = () => withParts({ use: records.map(partOf), ...mine })

      if (differing) {
        expect(make).toThrow("SPAR_PARTS_DISAGREE")

        return
      }

      const made = make()

      expect(made["use"]).toBeUndefined()
      expect(made["ref"] ?? []).toEqual(valuesOf("ref"))
      expect(made["aria-describedby"] ?? "").toBe(
        valuesOf("aria-describedby").map(String).join(" "),
      )
      plain.forEach((name) => expect(made[name]).toBe(valuesOf(name).at(-1)))
      expect(ranBy(made["onClick"])).toEqual(valuesOf("onClick"))
    },
  )

  it.live("follows a Reactive in what it joins", () =>
    Effect.gen(function* () {
      const said = yield* SubscriptionRef.make<string | null>("a")
      const made = withParts({
        use: Part.make({ "aria-describedby": Reactive.fromRef(said) }),
        "aria-describedby": "b",
      })["aria-describedby"]

      expect(yield* present(made)).toBe("a b")
      yield* SubscriptionRef.set(said, null)
      expect(yield* present(made)).toBe("b")
    }),
  )
})

const present = (value: unknown) => (isReactive(value) ? value.get : Effect.succeed("not followed"))

const ranBy = (handler: unknown): ReadonlyArray<unknown> => {
  if (handler === undefined) return []

  return typeof handler === "function" ? handler(new Event("click")) : [handler]
}
