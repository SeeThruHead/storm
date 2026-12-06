import { describe, expect, it } from "@effect/vitest"
import {
  Cause,
  Deferred,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Schema,
  Stream,
  SubscriptionRef,
} from "effect"
import { App, Reactive, Renderer, Server } from "spar"
import * as Testing from "spar/testing"
import * as Cell from "../src/render/internal/cell.ts"
import { toHtml } from "../src/render/internal/html.ts"
import { intrinsic } from "../src/render/internal/element.ts"
import { fromCell } from "../src/render/internal/reactive.ts"

const letters = Schema.String.check(Schema.isPattern(/^[a-z]{0,3}$/))

const Text = Schema.TaggedStruct("Text", { text: letters })

const Number = Schema.TaggedStruct("Number", {
  number: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 99 })),
})

const Nothing = Schema.TaggedStruct("Nothing", {
  kind: Schema.Literals(["null", "undefined", "false"]),
})

const Odd = Schema.TaggedStruct("Odd", {
  kind: Schema.Literals([
    "true",
    "record",
    "bare record",
    "function",
    "symbol",
    "effect",
    "stream",
    "option",
    "set",
  ]),
})

type Spec =
  | typeof Text.Type
  | typeof Number.Type
  | typeof Nothing.Type
  | typeof Odd.Type
  | { readonly _tag: "Element"; readonly child: Spec }
  | { readonly _tag: "Many"; readonly children: ReadonlyArray<Spec> }
  | {
      readonly _tag: "Reactive"
      readonly by: "ref" | "cell" | "map"
      readonly first: Spec
      readonly next: Spec
    }

const Nested = Schema.suspend((): Schema.Codec<Spec> => Spec)

const Spec: Schema.Codec<Spec> = Schema.Union([
  Text,
  Number,
  Nothing,
  Odd,
  Schema.TaggedStruct("Element", { child: Nested }),
  Schema.TaggedStruct("Many", { children: Schema.Array(Nested).check(Schema.isMaxLength(3)) }),
  Schema.TaggedStruct("Reactive", {
    by: Schema.Literals(["ref", "cell", "map"]),
    first: Nested,
    next: Nested,
  }),
])

const nothings = { null: null, undefined, false: false }

const odds: Readonly<Record<(typeof Odd.Type)["kind"], unknown>> = {
  true: true,
  record: { a: 1 },
  "bare record": Object.create(null),
  function: () => "a",
  symbol: Symbol("a"),
  effect: Effect.succeed("a"),
  stream: Stream.make("a"),
  option: Option.some("a"),
  set: new Set(["a"]),
}

type Built = { readonly child: unknown; readonly change: Effect.Effect<void> }

const still = (child: unknown): Built => ({ child, change: Effect.void })

const sourceOf = Effect.fnUntraced(function* (by: "ref" | "cell" | "map", first: unknown) {
  if (by === "ref") {
    const ref = yield* SubscriptionRef.make(first)

    return {
      source: Reactive.fromRef(ref),
      set: (next: unknown) => SubscriptionRef.set(ref, next),
    }
  }

  const cell = Cell.make(first)
  const source = fromCell(cell)

  return {
    source: by === "cell" ? source : Reactive.map(source, (now) => now),
    set: (next: unknown) => Effect.sync(() => cell.write(next)),
  }
})

const build: (spec: Spec) => Effect.Effect<Built> = Effect.fnUntraced(function* (spec: Spec) {
  if (spec._tag === "Text") return still(spec.text)
  if (spec._tag === "Number") return still(spec.number)
  if (spec._tag === "Nothing") return still(nothings[spec.kind])
  if (spec._tag === "Odd") return still(odds[spec.kind])
  if (spec._tag === "Element") {
    const { child, change } = yield* build(spec.child)

    return { child: intrinsic("b", { children: child }), change }
  }
  if (spec._tag === "Many") {
    const all = yield* Effect.forEach(spec.children, build)

    return {
      child: all.map(({ child }) => child),
      change: Effect.forEach(all, ({ change }) => change, { discard: true }),
    }
  }

  const first = yield* build(spec.first)
  const next = yield* build(spec.next)
  const { source, set } = yield* sourceOf(spec.by, first.child)

  return { child: source, change: set(next.child) }
})

const isText = (spec: Spec): boolean =>
  spec._tag === "Text" || spec._tag === "Number" || spec._tag === "Nothing"

const joined = (shown: ReadonlyArray<Option.Option<string>>): Option.Option<string> =>
  Option.map(Option.all(shown), (texts) => texts.join(""))

const atFirst = (spec: Spec): Option.Option<string> => {
  if (spec._tag === "Text") return Option.some(spec.text)
  if (spec._tag === "Number") return Option.some(`${spec.number}`)
  if (spec._tag === "Nothing") return Option.some("")
  if (spec._tag === "Odd") return Option.none()
  if (spec._tag === "Element") return atFirst(spec.child)
  if (spec._tag === "Many") return joined(spec.children.map(atFirst))

  return atFirst(spec.first)
}

const afterwards = (spec: Spec): Option.Option<string> => {
  if (spec._tag === "Element") return afterwards(spec.child)
  if (spec._tag === "Many") return joined(spec.children.map(afterwards))
  if (spec._tag !== "Reactive") return atFirst(spec)

  return isText(spec.first) && !isText(spec.next) ? Option.none() : atFirst(spec.next)
}

const holding = (child: unknown) => {
  const Page = () => intrinsic("main", { children: child })

  return Page
}

const shown = (target: HTMLElement): string => target.querySelector("main")?.textContent ?? "absent"

const drawsOrDies = Effect.fnUntraced(function* (spec: Spec) {
  const told = yield* Deferred.make<string>()
  const target = yield* Effect.acquireRelease(
    Effect.sync(() => document.body.appendChild(document.createElement("div"))),
    (node) => Effect.sync(() => node.remove()),
  )
  const { child, change } = yield* build(spec)
  const mounted = yield* App.mount(holding(child), { target, layer: Layer.empty }).pipe(
    Effect.provideService(App.CrashReporter, (defect) =>
      Effect.asVoid(Deferred.succeed(told, String(defect))),
    ),
    Effect.forkScoped({ startImmediately: true }),
  )
  const died = Effect.race(
    Deferred.await(told),
    Effect.flatMap(Fiber.await(mounted), (exit) =>
      Exit.isFailure(exit) ? Effect.succeed(Cause.pretty(exit.cause)) : Effect.never,
    ),
  )
  const becomes = (wanted: Option.Option<string>) =>
    Option.match(wanted, {
      onNone: () =>
        Effect.map(Effect.timeout(died, "1 second"), (said) =>
          expect(said).toMatch(/\[SPAR_(?:CHILD_NOT_DRAWN|ELEMENT_AFTER_TEXT)\]/),
        ),
      onSome: (text) => Testing.eventually(() => expect(shown(target)).toBe(text)),
    })

  yield* becomes(atFirst(spec))
  if (Option.isNone(atFirst(spec))) return

  yield* change
  yield* becomes(afterwards(spec))
})

const textIn = (html: string): string => {
  const holder = document.createElement("div")

  holder.insertAdjacentHTML("beforeend", html)

  return holder.textContent
}

const everyKind = (letter: string, number: number): ReadonlyArray<Spec> => [
  { _tag: "Text", text: letter },
  { _tag: "Number", number },
  { _tag: "Nothing", kind: "null" },
  { _tag: "Odd", kind: "record" },
  { _tag: "Element", child: { _tag: "Text", text: letter } },
  {
    _tag: "Many",
    children: [
      { _tag: "Element", child: { _tag: "Text", text: letter } },
      { _tag: "Number", number },
    ],
  },
  { _tag: "Many", children: [{ _tag: "Odd", kind: "symbol" }] },
  {
    _tag: "Reactive",
    by: "cell",
    first: { _tag: "Text", text: letter },
    next: { _tag: "Text", text: "z" },
  },
]

const changes = everyKind("a", 7).flatMap((first) =>
  everyKind("b", 8).flatMap((next) =>
    (["ref", "cell", "map"] as const).map((by) => ({ first, next, by })),
  ),
)

const said = (child: unknown) =>
  Effect.map(Effect.exit(Server.renderToString(holding(child), { layer: Renderer.html })), String)

describe("anything a view is given to show", () => {
  it.live.prop(
    "is drawn, or dies with a code, first and after it changes",
    [Spec],
    ([spec]) => Effect.scoped(drawsOrDies(spec)),
    { arbitrary: { runs: 300 } },
  )

  it.live.prop(
    "is drawn, or dies with a code, on the server",
    [Spec],
    Effect.fnUntraced(function* ([spec]) {
      const { child } = yield* build(spec)
      const exit = yield* Effect.exit(Effect.scoped(toHtml(child)))

      yield* Option.match(atFirst(spec), {
        onNone: () => Effect.sync(() => expect(String(exit)).toContain("SPAR_CHILD_NOT_DRAWN")),
        onSome: (text) => Effect.map(exit, (html) => expect(textIn(html)).toBe(text)),
      })
    }),
  )

  it.live.each(changes)(
    "is drawn, or dies with a code, as $first._tag becomes $next._tag by $by",
    (change) => Effect.scoped(drawsOrDies({ _tag: "Reactive", ...change })),
  )

  it.live("says what it was given, and dies in a page drawn on the server", () =>
    Effect.gen(function* () {
      expect(yield* said({ a: 1 })).toContain("cannot be drawn: Object.")
      expect(yield* said(Object.create(null))).toContain("cannot be drawn: object.")
      expect(yield* said(new Set())).toContain("cannot be drawn: Set.")
      expect(yield* said(true)).toContain("cannot be drawn: boolean (true).")
      expect(yield* said(10n)).toContain("10")
    }),
  )
})
