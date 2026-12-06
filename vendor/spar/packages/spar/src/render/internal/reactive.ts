import { Effect, Function, Predicate, Queue, Stream, SubscriptionRef } from "effect"
import type { Scope } from "effect"
import { Atom, AtomRegistry } from "effect/reactivity"
import * as Cell from "./cell.ts"

export const TypeId = "~spar/Reactive"

export const Observe: unique symbol = Symbol.for("~spar/Reactive/observe")

export const Backing: unique symbol = Symbol.for("~spar/Reactive/backing")

export const Direct: unique symbol = Symbol.for("~spar/Reactive/direct")

export type Now<A> = {
  readonly read: () => A
  readonly watch: (listener: Cell.Listener<A>, onError: (defect: unknown) => void) => Cell.Stop
  watchFrom(first: A, listener: Cell.Listener<A>, onError: (defect: unknown) => void): Cell.Stop
}

export type Reactive<A> = {
  readonly [TypeId]: typeof TypeId
  readonly get: Effect.Effect<A>
  readonly changes: Stream.Stream<A>
  readonly [Observe]: (
    listener: Cell.Listener<A>,
    onError: (defect: unknown) => void,
  ) => Effect.Effect<Cell.Stop>
  readonly [Direct]: Now<A> | undefined
}

export type Backed<A, Held extends Cell.Cell<A> = Cell.Cell<A>> = Reactive<A> & {
  readonly [Backing]: Held
}

export const Writable: unique symbol = Symbol.for("~spar/Reactive/writable")

export const Typed: unique symbol = Symbol.for("~spar/Reactive/typed")

export type Typed<A> = Reactive<A> & ({ readonly [Backing]: unknown } | { readonly [Typed]: true })

export const typed = <A>(source: Reactive<A>): Typed<A> => ({
  [TypeId]: TypeId,
  get get() {
    return source.get
  },
  get changes() {
    return source.changes
  },
  [Observe]: (listener, onError) => source[Observe](listener, onError),
  get [Direct]() {
    return source[Direct]
  },
  [Typed]: true,
})

export const make = <A>(get: Effect.Effect<A>, changes: Stream.Stream<A>): Reactive<A> => ({
  [TypeId]: TypeId,
  get,
  changes: Stream.changes(changes),
  [Observe]: (listener, onError) =>
    Effect.map(
      Effect.forkDetach(
        Stream.runForEach(Stream.changes(changes), (value) =>
          Effect.sync(() => Cell.guarded(listener, onError)(value)),
        ),
        { startImmediately: true },
      ),
      (fiber) => () => fiber.interruptUnsafe(),
    ),
  [Direct]: undefined,
})

export const isReactive = (value: unknown): value is Reactive<unknown> =>
  Predicate.hasProperty(value, TypeId)

const isWritten = (held: unknown): boolean =>
  Predicate.hasProperty(held, Writable) && held[Writable] === true

export const isWritable = (value: object): boolean => {
  if (Typed in value) return true

  return Predicate.hasProperty(value, Backing) && isWritten(value[Backing])
}

export type Derived<A> = Reactive<A> & {
  readonly [Typed]?: never
  readonly [Backing]?: Cell.Cell<A> & { readonly [Writable]?: never }
}

export const succeed = <A>(value: A): Reactive<A> => ({
  [TypeId]: TypeId,
  get: Effect.succeed(value),
  changes: Stream.empty,
  [Observe]: () => Effect.succeed(Function.constVoid),
  [Direct]: {
    read: () => value,
    watch: () => Function.constVoid,
    watchFrom: () => Function.constVoid,
  },
})

class FromCell<A, Held extends Cell.Cell<A>> implements Backed<A, Held>, Now<A> {
  readonly [TypeId] = TypeId
  readonly [Backing]: Held

  constructor(cell: Held) {
    this[Backing] = cell
  }

  get get(): Effect.Effect<A> {
    return Effect.sync(() => this[Backing].read())
  }

  get changes(): Stream.Stream<A> {
    const cell = this[Backing]

    return Stream.callback<A>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          Queue.offerUnsafe(queue, cell.read())

          return cell.subscribe((value) => {
            Queue.offerUnsafe(queue, value)
          })
        }),
        (stop) => Effect.sync(stop),
      ),
    )
  }

  [Observe](
    listener: Cell.Listener<A>,
    onError: (defect: unknown) => void,
  ): Effect.Effect<Cell.Stop> {
    return Effect.sync(() => this.watch(listener, onError))
  }

  get [Direct](): Now<A> {
    return this
  }

  read(): A {
    return this[Backing].read()
  }

  watch(listener: Cell.Listener<A>, onError: (defect: unknown) => void): Cell.Stop {
    return this[Backing].subscribe(Cell.guarded(listener, onError))
  }

  watchFrom(_first: A, listener: Cell.Listener<A>, onError: (defect: unknown) => void): Cell.Stop {
    return this.watch(listener, onError)
  }
}

export const fromCell = <A>(cell: Cell.Cell<A>): Backed<A> => new FromCell(cell)

export const backedBy = <A, Held extends Cell.Cell<A>>(cell: Held): Backed<A, Held> =>
  new FromCell<A, Held>(cell)

class Mapped<A, B> implements Reactive<B> {
  readonly [TypeId] = TypeId
  readonly self: Reactive<A>
  readonly f: (value: A) => B

  constructor(self: Reactive<A>, f: (value: A) => B) {
    this.self = self
    this.f = f
  }

  get get(): Effect.Effect<B> {
    return Effect.map(this.self.get, this.f)
  }

  get changes(): Stream.Stream<B> {
    return Stream.changes(Stream.map(this.self.changes, this.f))
  }

  [Observe](
    listener: Cell.Listener<B>,
    onError: (defect: unknown) => void,
  ): Effect.Effect<Cell.Stop> {
    return this.self[Observe](Cell.mapped(this.f, listener), onError)
  }

  get [Direct](): Now<B> | undefined {
    return this.self[Direct] === undefined ? undefined : new MappedNow(this.self[Direct], this.f)
  }
}

class MappedNow<A, B> implements Now<B> {
  readonly source: Now<A>
  readonly f: (value: A) => B

  constructor(source: Now<A>, f: (value: A) => B) {
    this.source = source
    this.f = f
  }

  read(): B {
    return this.f(this.source.read())
  }

  watch(listener: Cell.Listener<B>, onError: (defect: unknown) => void): Cell.Stop {
    return this.source.watch(Cell.mapped(this.f, listener), onError)
  }

  watchFrom(first: B, listener: Cell.Listener<B>, onError: (defect: unknown) => void): Cell.Stop {
    return this.source.watch(Cell.mapped(this.f, listener, first), onError)
  }
}

export const map = <A, B>(self: Reactive<A>, f: (value: A) => B): Reactive<B> => new Mapped(self, f)

export const observed = <A>(
  source: Reactive<A>,
  listener: Cell.Listener<A>,
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.asVoid(
    Effect.acquireRelease(source[Observe](listener, Function.constVoid), (stop) =>
      Effect.sync(stop),
    ),
  )

export const fromRef = <A>(ref: SubscriptionRef.SubscriptionRef<A>): Reactive<A> =>
  make(SubscriptionRef.get(ref), SubscriptionRef.changes(ref))

export const fromStream = Effect.fnUntraced(function* <A, R>(
  initial: A,
  stream: Stream.Stream<A, never, R>,
) {
  const current = Cell.make(initial)

  yield* Effect.forkScoped(
    Stream.runForEach(stream, (value) => Effect.sync(() => current.write(value))),
    { startImmediately: true },
  )

  return fromCell(current)
})

export const fromAtom = Effect.fnUntraced(function* <A>(atom: Atom.Atom<A>) {
  const registry = yield* AtomRegistry.AtomRegistry

  yield* Atom.mount(atom)

  const current = Cell.make(registry.get(atom))

  yield* Effect.acquireRelease(
    Effect.sync(() => registry.subscribe(atom, (value) => current.write(value))),
    (stop) => Effect.sync(stop),
  )

  return fromCell(current)
})

export const zip = Effect.fnUntraced(function* <A, B>(left: Reactive<A>, right: Reactive<B>) {
  const first = yield* left.get
  const second = yield* right.get
  const both = Cell.make<readonly [A, B]>([first, second])

  yield* observed(left, (value) => both.write([value, both.read()[1]]))
  yield* observed(right, (value) => both.write([both.read()[0], value]))

  return fromCell(both)
})
