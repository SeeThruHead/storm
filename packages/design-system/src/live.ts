import { Predicate, Schema } from "effect"
import { Props, Reactive } from "spar"

export type Live<A> = A | Reactive.Reactive<A>

export const Live = <A>(schema: Schema.Codec<A, unknown>) => Schema.Union([schema, Props.Reactive(schema)])

const isReactive = <A>(value: Live<A>): value is Reactive.Reactive<A> => Predicate.hasProperty(value, "~spar/Reactive")

export const live = <A>(value: Live<A>): Reactive.Reactive<A> => (isReactive(value) ? value : Reactive.succeed(value))

export const liveMap = <A, B>(value: Live<A>, f: (now: A) => B): Reactive.Reactive<B> => Reactive.map(live(value), f)
