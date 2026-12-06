import { Effect, Option, Predicate, Schema } from "effect"
import type { Scope } from "effect"
import { run, write } from "./render/build/action.ts"
import type { Action } from "./render/build/action.ts"
import { ViewScope, pathOf } from "./render/build/place.ts"
import { kind, named } from "./render/build/props.ts"
import { map, typed, zip } from "./render/build/reactive.ts"
import type { Derived, Reactive, Typed } from "./render/build/reactive.ts"
import { uiWrite } from "./internal/uiWrite.ts"
import * as Timeline from "./render/Timeline.ts"
import * as UiState from "./UiState.ts"

export const Reason = Schema.Literals([
  "press",
  "choose",
  "key",
  "escape",
  "outside",
  "focus",
  "hover",
  "type",
])

export type Reason = typeof Reason.Type

export type Given<A> = {
  readonly value: Reactive<A>
  readonly onAsk: (next: A, reason: Reason) => Action
}

const isGiven = <A>(value: unknown): value is Given<A> =>
  Predicate.hasProperty(value, "onAsk") && Predicate.hasProperty(value, "value")

export const Given = <A>(_value: Schema.Codec<A, unknown>): Schema.declare<Given<A>> =>
  kind((value): value is Given<A> => isGiven<A>(value), named("held"))

export type Held<A> = {
  readonly value: Derived<A>
  readonly get: Effect.Effect<A>
  readonly ask: (next: A, reason: Reason) => UiState.Write
  readonly askWith: (change: (now: A) => A, reason: Reason) => UiState.Write
}

export type GivenText = {
  readonly value: Typed<string>
  readonly onAsk: Given<string>["onAsk"]
}

const asking =
  <A>(get: Effect.Effect<A>, ask: Held<A>["ask"]): Held<A>["askWith"] =>
  (change, reason) =>
    write(Effect.flatMap(get, (now) => run(ask(change(now), reason))))

const own = <A>(state: UiState.UiState<A>): Held<A> => {
  const ask: Held<A>["ask"] = (next, reason) => uiWrite(state, () => next, reason)

  return { value: UiState.value(state), get: state.get, ask, askWith: asking(state.get, ask) }
}

const lent = Effect.fnUntraced(function* <A>(
  name: string,
  schema: Schema.Codec<A, unknown>,
  given: Given<A>,
) {
  const scope = yield* ViewScope
  const place = `${pathOf(scope).join(" / ")} . ${name}`
  const encoded = Schema.encodeUnknownOption(Schema.toCodecJson(schema))
  const isSame = Schema.toEquivalence(schema)
  const answered = (next: A, reason: Reason): Action =>
    Effect.flatMap(given.value.get, (now) =>
      Timeline.note(
        "asked",
        place,
        () => ({ to: Option.getOrNull(encoded(next)), taken: isSame(now, next) }),
        reason,
      ),
    )
  const ask: Held<A>["ask"] = (next, reason) =>
    write(run([given.onAsk(next, reason), answered(next, reason)]))
  const held: Held<A> = {
    value: UiState.value(given.value),
    get: given.value.get,
    ask,
    askWith: asking(given.value.get, ask),
  }

  return held
})

export const make = <A>(
  name: string,
  schema: Schema.Codec<A, unknown>,
  initial: NoInfer<A>,
  given: Given<A> | null,
): Effect.Effect<Held<A>, never, ViewScope> =>
  given === null ? Effect.map(UiState.make(name, schema, initial), own) : lent(name, schema, given)

export type HeldText = Held<string> & { readonly text: Typed<string> }

const ownText = (state: UiState.UiState<string>): HeldText => ({ ...own(state), text: state })

const lentText = (name: string, given: GivenText): Effect.Effect<HeldText, never, ViewScope> =>
  Effect.map(lent(name, Schema.String, given), (held) => ({ ...held, text: given.value }))

export const makeText = (
  name: string,
  initial: string,
  given: GivenText | null,
): Effect.Effect<HeldText, never, ViewScope> =>
  given === null
    ? Effect.map(UiState.make(name, Schema.String, initial), ownText)
    : lentText(name, given)

export const drafted = (
  draft: UiState.UiState<string | null>,
  otherwise: Reactive<string>,
): Effect.Effect<Typed<string>, never, Scope.Scope> =>
  Effect.map(zip(draft, otherwise), (both) => typed(map(both, ([text, rest]) => text ?? rest)))
