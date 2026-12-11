import { Schema } from "effect"
import type { Effect } from "effect"

export const RecordedKind = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*$/)).pipe(
  Schema.brand("RecordedKind")
)

export type RecordedKind = typeof RecordedKind.Type

export const decision = RecordedKind.make("decision")

export type Record = {
  readonly kind: RecordedKind
  readonly text: string
  readonly why?: string
  readonly alternatives?: ReadonlyArray<string>
}

export class NotRecorded extends Schema.TaggedError<NotRecorded, { readonly brand: unique symbol }>()("NotRecorded", {
  message: Schema.NonEmptyString
}) {}

export const standingGuidance =
  "Record each design or technical decision as you make it with the record_decision tool: what you chose, why, and the alternatives you considered. Shane reviews your work by these decisions rather than by reading the code."

export const withGuidance = (brief: string): string => `${brief}\n\n${standingGuidance}`

export type Recorder = (record: Record) => Effect.Effect<void, NotRecorded>
