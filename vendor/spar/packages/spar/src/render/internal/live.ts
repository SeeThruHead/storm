import { Effect, Function, Queue, Stream } from "effect"
import { isAction, run, toAction } from "./action.ts"
import * as Cell from "./cell.ts"
import { drawnHere } from "./drawing.ts"
import { fragment, isElement, keyed } from "./element.ts"
import type { Element } from "./element.ts"
import { Direct, Observe, TypeId, isReactive, isWritable, map, succeed } from "./reactive.ts"
import type { Now, Reactive } from "./reactive.ts"
import { named } from "../named.ts"
import { viewWith } from "./inspect.ts"
import type { Fields } from "./props.ts"
import * as Diagnostics from "./said.ts"

const isLive = (value: unknown): value is Reactive<unknown> =>
  isReactive(value) && !isWritable(value)

const views = new WeakSet<object>()

export const asLive = <V extends (props: never) => Element>(draw: V): V => {
  views.add(draw)

  return draw
}

export const isBuilt = (draw: (props: never) => Element): boolean =>
  views.has(draw) || draw.length === 0

export const view = <V extends (props: never) => Element>(name: string, draw: V, at?: string): V =>
  asLive(named(name, draw, at))

export const liveWith = (
  fields: Fields,
  draw: (props: never) => Element,
  built: true | undefined,
): ((props: never) => Element) => {
  if (built !== true) throw refused("SPAR_VIEW_NOT_BUILT")

  return asLive(viewWith(fields, draw))
}

export const refused = (code: Diagnostics.RunCode): Error => new Error(Diagnostics.text(code))

type Values = ReadonlyArray<unknown>

type Draw = (...values: Values) => unknown

const readNow = (value: unknown): unknown => {
  if (!isLive(value)) return value

  const direct = value[Direct]
  if (direct === undefined) throw refused("SPAR_NO_VALUE_NOW")

  return direct.read()
}

class TogetherNow implements Now<unknown> {
  readonly values: Values
  readonly sources: ReadonlyArray<Now<unknown>>
  readonly draw: Draw

  constructor(values: Values, sources: ReadonlyArray<Now<unknown>>, draw: Draw) {
    this.values = values
    this.sources = sources
    this.draw = draw
  }

  read(): unknown {
    return this.draw(...this.values.map(readNow))
  }

  watch(listener: Cell.Listener<unknown>, onError: (defect: unknown) => void): Cell.Stop {
    return this.watchFrom(this.read(), listener, onError)
  }

  watchFrom(
    first: unknown,
    listener: Cell.Listener<unknown>,
    onError: (defect: unknown) => void,
  ): Cell.Stop {
    const changed = Cell.mapped(() => this.read(), listener, first)
    const stops = this.sources.map((source) => source.watch(changed, onError))

    return () => stops.forEach((stop) => stop())
  }
}

class Together implements Reactive<unknown> {
  readonly [TypeId] = TypeId
  readonly values: Values
  readonly draw: Draw

  constructor(values: Values, draw: Draw) {
    this.values = values
    this.draw = draw
  }

  get get(): Effect.Effect<unknown> {
    return Effect.map(
      Effect.forEach(this.values, (value) => (isLive(value) ? value.get : Effect.succeed(value))),
      (now) => this.draw(...now),
    )
  }

  get changes(): Stream.Stream<unknown> {
    return Stream.callback<unknown>((queue) =>
      Effect.acquireRelease(
        Effect.tap(
          this[Observe]((value) => Queue.offerUnsafe(queue, value), Function.constVoid),
          () => Effect.map(this.get, (value) => Queue.offerUnsafe(queue, value)),
        ),
        (stop) => Effect.sync(stop),
      ),
    ).pipe(Stream.changes)
  }

  [Observe](
    listener: Cell.Listener<unknown>,
    onError: (defect: unknown) => void,
  ): Effect.Effect<Cell.Stop> {
    const direct = this[Direct]
    if (direct !== undefined) return Effect.sync(() => direct.watch(listener, onError))

    return Effect.flatMap(
      Effect.forEach(this.values, (value) => (isLive(value) ? value.get : Effect.succeed(value))),
      (first) => {
        const held = Cell.make<Values>(first)
        const told = held.subscribe(
          Cell.guarded(
            Cell.mapped((all) => this.draw(...all), listener, this.draw(...first)),
            onError,
          ),
        )

        return Effect.map(
          Effect.forEach(this.values, (value, index) =>
            isLive(value)
              ? value[Observe]((now) => held.write(held.read().with(index, now)), onError)
              : Effect.succeed(Function.constVoid),
          ),
          (stops) => () => [told, ...stops].forEach((stop) => stop()),
        )
      },
    )
  }

  get [Direct](): Now<unknown> | undefined {
    const sources = this.values.filter(isLive)
    const direct = sources.flatMap((source) => source[Direct] ?? [])

    return direct.length === sources.length
      ? new TogetherNow(this.values, direct, this.draw)
      : undefined
  }
}

const settled = (drawn: unknown): unknown => {
  if (isReactive(drawn)) throw refused("SPAR_REACTIVE_IN_A_HOLE")

  return drawn
}

const following =
  (draw: Draw): Draw =>
  (...values) =>
    settled(draw(...values))

export const hole = (values: Values, draw: Draw): unknown => {
  const [only] = values
  if (!values.some(isLive)) return draw(...values)
  if (values.length === 1 && isLive(only)) return map(only, following(draw))

  return new Together(values, following(draw))
}

export const now = readNow

const isHeld = (given: unknown): given is Reactive<unknown> =>
  isReactive(given) && isWritable(given)

export const valueOf = (given: unknown): unknown =>
  isHeld(given) ? map(given, Function.identity) : given

export const argument = (given: unknown): unknown => {
  if (isHeld(given)) throw refused("SPAR_HANDLE_IN_A_CALL")

  return given
}

const rowsIn = (list: unknown): ReadonlyArray<unknown> => (Array.isArray(list) ? list : [])

export const field = (item: unknown, name: string): unknown =>
  hole([item], (current) => fieldOf(current, name))

const fieldOf = (item: unknown, name: string): unknown => Reflect.get(Object(item), name)

export const each = (
  list: unknown,
  key: (item: unknown) => unknown,
  row: (item: unknown, key: unknown) => Element,
): Element => {
  if (!isLive(list)) return fragment(rowsIn(list).map((item) => row(item, key(item))))

  const inPlace = drawnHere()

  return keyed({
    kind: "drawn",
    items: map(list, rowsIn),
    key: (item) => String(key(item)),
    draw: (id, item, first) => inPlace(() => row(item, key(first)), id),
  })
}

const asElement = (drawn: unknown): Element => (isElement(drawn) ? drawn : fragment([drawn]))

type Arm = () => unknown

const armAt = (arms: ReadonlyArray<Arm>, at: unknown): Element => {
  const arm = arms[Number(at)]

  return arm === undefined ? fragment([]) : asElement(arm())
}

const shownAt = (at: unknown): ReadonlyArray<unknown> => (at === -1 ? [] : [at])

export const choose = (index: unknown, arms: ReadonlyArray<Arm>): Element => {
  if (!isReactive(index)) return armAt(arms, index)

  const inPlace = drawnHere()

  return keyed({
    kind: "drawn",
    items: map(index, shownAt),
    key: String,
    draw: (key) => inPlace(() => armAt(arms, key)),
  })
}

export const handed = (value: unknown): Reactive<unknown> =>
  isReactive(value) ? value : succeed(value)

export const given = (tag: object, value: unknown): unknown => {
  if (isLive(value) && !views.has(tag)) throw refused("SPAR_REACTIVE_GIVEN_ONCE")

  return value
}

export const givenAll = <Props extends object>(tag: object, props: Props): Props => {
  Object.values(props).forEach((value) => given(tag, value))

  return props
}

const isAtHand = (value: unknown): boolean => !isLive(value) || value[Direct] !== undefined

const present =
  (read: () => unknown) =>
  (event: Event): unknown =>
    toAction(read(), event)

export const act = (values: Values, read: () => unknown): unknown => {
  if (!values.some(isLive)) return read()
  if (!values.every(isAtHand)) return present(read)

  return isAction(read()) ? Effect.suspend(() => run(read())) : present(read)
}

export const handler = present
