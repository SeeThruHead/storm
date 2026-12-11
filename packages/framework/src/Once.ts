import { Actor } from "@storm/kernel/Actor.ts"
import type { Brand } from "effect"
import {
  Context,
  Data,
  DateTime,
  Deferred,
  Duration,
  Effect,
  Exit,
  HashMap,
  Layer,
  Option,
  Predicate,
  Schedule,
  Schema,
  SynchronizedRef
} from "effect"
import type { ActionKey } from "@storm/kernel/Ids.ts"
import { ActionKeysRepo, OnceKey, stepOf } from "./ActionKeysRepo.ts"
import type { Kept } from "./ActionKeysRepo.ts"
import { CurrentActor } from "./Identity.ts"
import { KeyedBy } from "./Keyed.ts"
import { KeyReused } from "./KeyReused.ts"

export const keptFor = Duration.days(30)

const reused = new KeyReused({ message: "That key was already used, for another action or by someone else." })

type Flight = Deferred.Deferred<Option.Option<Kept>>

type Claim = Data.TaggedEnum<{
  Kept: { readonly kept: Kept }
  Running: { readonly flight: Flight }
  Leading: { readonly flight: Flight }
}>

const Claim = Data.taggedEnum<Claim>()

type Caller = Actor | null

const sameCaller = Schema.toEquivalence(Schema.NullOr(Actor))

const isOwnedBy = (kept: Kept, action: string, caller: Caller) =>
  kept.action === action && sameCaller(kept.caller, caller)

const answered = (kept: Kept, action: string, caller: Caller) =>
  isOwnedBy(kept, action, caller) ? Effect.succeed(kept.result) : Effect.fail(reused)

const forgotten = (repo: ActionKeysRepo["Service"]) =>
  Effect.flatMap(DateTime.now, (now) => repo.forgetBefore(DateTime.subtractDuration(now, keptFor)))

export class ActionKeys extends Context.Service<
  ActionKeys,
  {
    readonly once: <E, R>(
      key: OnceKey,
      action: string,
      run: Effect.Effect<string, E, R>
    ) => Effect.Effect<string, E | KeyReused, R>
  }
>()("@storm/framework/ActionKeys") {
  static readonly layer = Layer.effect(
    ActionKeys,
    Effect.gen(function* () {
      const repo = yield* ActionKeysRepo
      const flights = yield* SynchronizedRef.make(HashMap.empty<OnceKey, Flight>())
      yield* Effect.forkScoped(Effect.repeat(forgotten(repo), Schedule.spaced("1 day")))

      const fresh = (key: OnceKey, all: HashMap.HashMap<OnceKey, Flight>) =>
        Effect.flatMap(repo.find(key), (found) =>
          Option.match(found, {
            onSome: (kept): Effect.Effect<readonly [Claim, typeof all]> =>
              Effect.succeed([Claim.Kept({ kept }), all] as const),
            onNone: () =>
              Effect.map(
                Deferred.make<Option.Option<Kept>>(),
                (flight) => [Claim.Leading({ flight }), HashMap.set(all, key, flight)] as const
              )
          })
        )

      const claimed = (key: OnceKey) =>
        SynchronizedRef.modifyEffect(flights, (all) =>
          Option.match(HashMap.get(all, key), {
            onSome: (flight) => Effect.succeed([Claim.Running({ flight }), all] as const),
            onNone: () => fresh(key, all)
          })
        )

      const landed =
        (key: OnceKey, flight: Flight) =>
        <E>(exit: Exit.Exit<Kept, E>) =>
          Deferred.succeed(flight, Exit.getSuccess(exit)).pipe(
            Effect.andThen(SynchronizedRef.update(flights, HashMap.remove(key)))
          )

      const led = <E, R>(
        key: OnceKey,
        flight: Flight,
        action: string,
        caller: Caller,
        run: Effect.Effect<string, E, R>
      ) =>
        Effect.uninterruptibleMask((restore) =>
          restore(run).pipe(
            Effect.flatMap((result) => Effect.map(DateTime.now, (at) => ({ action, caller, result, at }))),
            Effect.tap((kept) => repo.keep(key, kept)),
            Effect.onExit(landed(key, flight)),
            Effect.map((kept) => kept.result)
          )
        )

      const once = <E, R>(
        key: OnceKey,
        action: string,
        run: Effect.Effect<string, E, R>
      ): Effect.Effect<string, E | KeyReused, R> =>
        Effect.flatMap(Effect.serviceOption(CurrentActor), (actor) =>
          Effect.flatMap(claimed(key), (claim) => {
            const caller = Option.getOrNull(actor)

            return Claim.$match(claim, {
              Kept: ({ kept }) => answered(kept, action, caller),
              Leading: ({ flight }) => led(key, flight, action, caller, run),
              Running: ({ flight }) =>
                Effect.flatMap(Deferred.await(flight), (settled) =>
                  Option.match(settled, {
                    onNone: () => once(key, action, run),
                    onSome: (kept) => answered(kept, action, caller)
                  })
                )
            })
          })
        )

      return ActionKeys.of({ once })
    })
  )

  static readonly memory = ActionKeys.layer.pipe(Layer.provide(ActionKeysRepo.memory))

  static readonly sqlite = (filename: string) => ActionKeys.layer.pipe(Layer.provide(ActionKeysRepo.sqlite(filename)))
}

const decodeKey = Schema.decodeUnknownOption(OnceKey)

const keyIn = (payload: object, field: string | undefined): Option.Option<OnceKey> => {
  if (field === undefined) return Option.none()

  if (!Predicate.hasProperty(payload, field)) return Option.none()

  return decodeKey(payload[field])
}

export const keyed = <S extends Schema.Top & { readonly Type: Brand.Brand<"KeptOnce"> }>(
  action: Readonly<Record<"_tag", string>> & {
    readonly successSchema: S
    readonly annotations: Context.Context<never>
  }
) => {
  const field = Context.get(action.annotations, KeyedBy)
  const codec = Schema.fromJsonString(Schema.toCodecJson(action.successSchema))
  const encoded = Schema.encodeUnknownEffect(codec)
  const decoded = Schema.decodeEffect(codec)

  return Effect.fnUntraced(function* <E, R>(
    payload: object,
    run: Effect.Effect<Brand.Brand.Unbranded<S["Type"]>, E, R>
  ) {
    const key = keyIn(payload, field)
    const done = Effect.flatMap(run, (value) => Effect.orDie(encoded(value)))
    const keys = yield* ActionKeys
    const result = Option.isNone(key) ? yield* done : yield* keys.once(key.value, action._tag, done)

    return yield* Effect.orDie(decoded(result))
  })
}

export const keyedStep = <S extends Schema.Top>(action: string, schema: S) => {
  const codec = Schema.fromJsonString(Schema.toCodecJson(schema))
  const encoded = Schema.encodeUnknownEffect(codec)
  const decoded = Schema.decodeEffect(codec)

  return Effect.fnUntraced(function* <E, R>(
    step: { readonly key: ActionKey; readonly name: string },
    run: Effect.Effect<S["Type"], E, R>
  ) {
    const keys = yield* ActionKeys
    const done = Effect.flatMap(run, (value) => Effect.orDie(encoded(value)))
    const result = yield* keys.once(stepOf(step.key, step.name), action, done)

    return yield* Effect.orDie(decoded(result))
  })
}
