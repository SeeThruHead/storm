import { Effect, Schedule } from "effect"

export const markNotSaved = "Storm could not save that mark. Pick it again."

const isRefusal = (error: { readonly _tag: string }): boolean => error._tag === "MarkRefused"

export const markSaved = <E extends { readonly _tag: string }, R>(sending: Effect.Effect<unknown, E, R>) =>
  sending.pipe(
    Effect.retry({ times: 3, schedule: Schedule.exponential("200 millis"), while: (error) => !isRefusal(error) }),
    Effect.as(""),
    Effect.catchCause((cause) => Effect.as(Effect.logWarning("The mark was not saved", cause), markNotSaved))
  )
