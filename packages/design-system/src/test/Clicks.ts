import { Effect, Ref } from "effect"

export const recordClicks = Effect.gen(function* () {
  const seen = yield* Ref.make<ReadonlyArray<string>>([])

  return {
    note: (what: string) => Ref.update(seen, (all) => [...all, what]),
    after: (count: number) =>
      Ref.get(seen).pipe(Effect.repeat({ until: (all) => all.length >= count }), Effect.timeout("1 second"))
  }
})
