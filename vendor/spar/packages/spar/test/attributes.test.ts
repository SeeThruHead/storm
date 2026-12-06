import { describe, expect, it } from "@effect/vitest"
import {
  Cause,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect"
import { App, Markup, Reactive } from "spar"
import * as Testing from "spar/testing"
import * as Cell from "../src/render/internal/cell.ts"
import { intrinsic } from "../src/render/internal/element.ts"
import { toHtml } from "../src/render/internal/html.ts"
import { fromCell } from "../src/render/internal/reactive.ts"

const handle = { "~spar/Handle": Stream.empty }

const values = {
  text: "a",
  number: 7,
  big: 8n,
  on: true,
  off: false,
  null: null,
  undefined,
  record: { a: 1 },
  bare: Object.create(null),
  instance: new Set(["a"]),
  list: ["a"],
  function: () => [],
  symbol: Symbol("a"),
  effect: Effect.void,
  stream: Stream.make("a"),
  markup: Markup.trusted("<b>a</b>"),
  handle,
  reactive: Reactive.succeed("a"),
}

type Kind = keyof typeof values

const Kind = Schema.Literals([
  "text",
  "number",
  "big",
  "on",
  "off",
  "null",
  "undefined",
  "record",
  "bare",
  "instance",
  "list",
  "function",
  "symbol",
  "effect",
  "stream",
  "markup",
  "handle",
  "reactive",
])

type Slot = {
  readonly name: string
  readonly props: (value: unknown) => Readonly<Record<string, unknown>>
  readonly read: (node: HTMLElement) => string | null
  readonly becomes: Partial<Readonly<Record<Kind, string | null>>>
  readonly refusedByTypes?: ReadonlyArray<Kind>
}

const written = { text: "a", number: "7", big: "8" }

const absent = { null: null, undefined: null }

const given = (name: string) => ({
  name,
  props: (value: unknown) => ({ [name]: value }),
  read: (node: HTMLElement) => node.getAttribute(name),
})

const slots: ReadonlyArray<Slot> = [
  { ...given("data-x"), becomes: { ...written, ...absent, on: "", off: null } },
  { ...given("aria-busy"), becomes: { ...written, ...absent, on: "true", off: "false" } },
  {
    ...given("title"),
    becomes: { ...written, ...absent },
    refusedByTypes: ["on", "off"],
  },
  {
    ...given("hidden"),
    becomes: { ...absent, on: "", off: null },
    refusedByTypes: ["text", "number", "big", "reactive"],
  },
  {
    ...given("draggable"),
    becomes: { ...absent, on: "true", off: "false" },
    refusedByTypes: ["text", "number", "big", "reactive"],
  },
  {
    name: "a class",
    props: (value) => ({ class: { a: value } }),
    read: (node) => (node.classList.contains("a") ? "a" : null),
    becomes: { ...absent, on: "a", off: null },
  },
  {
    name: "a style",
    props: (value) => ({ style: { "--x": value } }),
    read: (node) => node.style.getPropertyValue("--x") || null,
    becomes: { ...written, ...absent, off: null },
  },
  {
    name: "markup",
    props: (value) => ({ markup: value }),
    read: (node) => node.innerHTML || null,
    becomes: { ...absent, markup: "<b>a</b>" },
  },
]

const isTried = (slot: Slot, kind: Kind): boolean => !(slot.refusedByTypes ?? []).includes(kind)

const kinds: ReadonlyArray<Kind> = Kind.literals

const bound = (slot: Slot, kind: Kind): Slot["becomes"][Kind] =>
  kind === "reactive" ? slot.becomes.text : slot.becomes[kind]

const held = (props: Readonly<Record<string, unknown>>) => {
  const Page = () => intrinsic("main", props)

  return Page
}

const mounted = Effect.fnUntraced(function* (props: Readonly<Record<string, unknown>>) {
  const told = yield* Deferred.make<string>()
  const target = yield* Effect.acquireRelease(
    Effect.sync(() => document.body.appendChild(document.createElement("div"))),
    (node) => Effect.sync(() => node.remove()),
  )
  const fiber = yield* App.mount(held(props), { target, layer: Layer.empty }).pipe(
    Effect.provideService(App.CrashReporter, (defect) =>
      Effect.asVoid(Deferred.succeed(told, String(defect))),
    ),
    Effect.forkScoped({ startImmediately: true }),
  )
  const died = Effect.race(
    Deferred.await(told),
    Effect.flatMap(Fiber.await(fiber), (exit) =>
      Exit.isFailure(exit) ? Effect.succeed(Cause.pretty(exit.cause)) : Effect.never,
    ),
  )
  const dies = Effect.map(Effect.timeout(died, "1 second"), (said) =>
    expect(said).toContain("[SPAR_ATTRIBUTE_NOT_SET]"),
  )
  const shows = (slot: Slot, wanted: string | null) =>
    Testing.eventually(() => {
      const node = target.querySelector("main")

      expect(node === null ? "no element" : slot.read(node)).toBe(wanted)
    })

  return { dies, shows, target }
})

const isSet = (slot: Slot, kind: Kind): boolean => bound(slot, kind) !== undefined

const first = Effect.fnUntraced(function* (slot: Slot, kind: Kind) {
  const page = yield* mounted(slot.props(values[kind]))
  const wanted = bound(slot, kind)

  yield* wanted === undefined ? page.dies : page.shows(slot, wanted)
}, Effect.scoped)

const changing = Effect.fnUntraced(function* (
  slot: Slot,
  before: Kind,
  after: Kind,
  by: "ref" | "cell",
) {
  const ref = yield* SubscriptionRef.make<unknown>(values[before])
  const cell = Cell.make<unknown>(values[before])
  const page = yield* mounted(slot.props(by === "ref" ? Reactive.fromRef(ref) : fromCell(cell)))
  const wanted = slot.becomes[before]

  if (wanted === undefined) return yield* page.dies

  yield* page.shows(slot, wanted)
  yield* by === "ref"
    ? SubscriptionRef.set(ref, values[after])
    : Effect.sync(() => cell.write(values[after]))

  const next = slot.becomes[after]

  yield* next === undefined ? page.dies : page.shows(slot, next)
}, Effect.scoped)

const onServer = Effect.fnUntraced(function* (slot: Slot, kind: Kind) {
  const exit = yield* Effect.exit(
    Effect.scoped(toHtml(intrinsic("main", slot.props(values[kind])))),
  )
  const wanted = bound(slot, kind)
  if (wanted === undefined) return expect(String(exit)).toContain("SPAR_ATTRIBUTE_NOT_SET")

  const holder = document.createElement("div")

  holder.insertAdjacentHTML("beforeend", yield* exit)

  const node = holder.querySelector("main")

  expect(node === null ? "no element" : slot.read(node)).toBe(wanted)
})

const pairs = slots.flatMap((slot) =>
  kinds.filter((kind) => isTried(slot, kind)).map((kind) => ({ slot, name: slot.name, kind })),
)

const changes = slots.flatMap((slot) =>
  kinds
    .filter((kind) => isTried(slot, kind) && isSet(slot, kind) && kind !== "reactive")
    .flatMap((before) =>
      kinds
        .filter((kind) => isTried(slot, kind))
        .flatMap((after) =>
          (["ref", "cell"] as const).map((by) => ({ slot, name: slot.name, before, after, by })),
        ),
    ),
)

describe("anything an attribute is given", () => {
  it.live.each(pairs)("$name given $kind is set, or dies with a code", ({ slot, kind }) =>
    first(slot, kind),
  )

  it.live.each(pairs)("$name given $kind is sent, or dies with a code", ({ slot, kind }) =>
    onServer(slot, kind),
  )

  it.live.each(changes)(
    "$name is followed from $before to $after by $by, or dies with a code",
    ({ slot, before, after, by }) => changing(slot, before, after, by),
  )

  it.live.prop(
    "is set, or dies with a code, whatever comes after what",
    [Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: slots.length - 1 })), Kind, Kind],
    Effect.fnUntraced(function* ([at, before, after]) {
      const slot = slots[at]
      if (slot === undefined || !isTried(slot, before) || !isTried(slot, after)) return

      yield* changing(slot, before, after, "cell")
      yield* onServer(slot, after)
    }),
    { arbitrary: { runs: 300 } },
  )

  it.live("a class, a style or a ref that is not one dies with a code", () =>
    Effect.forEach(
      [
        { class: ["a"] },
        { class: new Set(["a"]) },
        { class: Reactive.succeed({ a: true }) },
        { style: ["a"] },
        { style: new Map() },
        { ref: "a" },
        { ref: {} },
        { title: handle },
      ],
      (props) =>
        Effect.gen(function* () {
          const page = yield* mounted(props)

          yield* page.dies
          expect(
            String(yield* Effect.exit(Effect.scoped(toHtml(intrinsic("main", props))))),
          ).toContain("SPAR_ATTRIBUTE_NOT_SET")
        }).pipe(Effect.scoped),
      { discard: true },
    ),
  )

  it.live("a ref or a handler may be nothing", () =>
    Effect.gen(function* () {
      const page = yield* mounted({ ref: null, onClick: undefined, onInput: null, title: "a" })

      yield* page.shows({ ...given("title"), becomes: {} }, "a")
      expect(
        yield* Effect.scoped(
          toHtml(intrinsic("main", { ref: undefined, onClick: null, onInput: [] })),
        ),
      ).toBe("<main></main>")
    }).pipe(Effect.scoped),
  )

  it.live.each(kinds)("a handler that is %s can be run, or dies with a code", (kind) =>
    Effect.gen(function* () {
      const runs: ReadonlyArray<Kind> = ["function", "effect", "list", "null", "undefined"]
      const props = { onClick: values[kind] }
      const exit = yield* Effect.exit(Effect.scoped(toHtml(intrinsic("main", props))))
      const page = yield* mounted(props)

      if (!runs.includes(kind)) {
        expect(String(exit)).toContain("onClick was given something it cannot be")

        return yield* page.dies
      }

      expect(yield* exit).toBe("<main></main>")
      yield* page.shows({ ...given("title"), becomes: {} }, null)
    }).pipe(Effect.scoped),
  )

  it.live("what a handler gives can be run, or dies with a code", () =>
    Effect.gen(function* () {
      const ran = yield* Deferred.make<string>()
      const reported = yield* SubscriptionRef.make<ReadonlyArray<string>>([])
      const target = yield* Effect.acquireRelease(
        Effect.sync(() => document.body.appendChild(document.createElement("div"))),
        (node) => Effect.sync(() => node.remove()),
      )
      const Page = () =>
        intrinsic("main", {
          children: [
            intrinsic("button", { id: "nothing", onClick: () => undefined }),
            intrinsic("button", { id: "number", onClick: () => 5 }),
            intrinsic("button", { id: "deep", onClick: [[Effect.void, null], { a: 1 }] }),
            intrinsic("button", { id: "effect", onClick: () => Deferred.succeed(ran, "ran") }),
          ],
        })

      yield* App.mount(Page, { target, layer: Layer.empty }).pipe(
        Effect.provideService(App.CrashReporter, (defect) =>
          SubscriptionRef.update(reported, (all) => [...all, String(defect)]),
        ),
        Effect.forkScoped({ startImmediately: true }),
      )

      const press = (id: string) =>
        Effect.sync(() => target.querySelector<HTMLElement>(`#${id}`)?.click())

      yield* press("nothing")
      yield* press("effect")
      expect(yield* Deferred.await(ran)).toBe("ran")
      expect(yield* SubscriptionRef.get(reported)).toEqual([])
      yield* press("number")
      yield* press("deep")
      yield* Effect.flatMap(SubscriptionRef.get(reported), (all) =>
        Effect.sync(() => {
          expect(all).toHaveLength(2)
          expect(all[0]).toContain("SPAR_NOT_AN_ACTION")
          expect(all[0]).toContain("number (5)")
          expect(all[1]).toContain("cannot be run: Object")
        }),
      ).pipe(Effect.retry({ times: 50 }))
    }).pipe(Effect.scoped),
  )
})
