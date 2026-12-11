import { FactId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"

export const Seq = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(Schema.brand("Seq"))

export type Seq = typeof Seq.Type

export const start: Seq = Seq.make(0)

export const FactKind = Schema.String.check(Schema.isPattern(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/)).pipe(
  Schema.brand("FactKind")
)

export type FactKind = typeof FactKind.Type

export const NewFact = Schema.Struct({
  id: FactId,
  at: Schema.DateTimeUtc,
  kind: FactKind,
  data: Schema.Json
})

export type NewFact = typeof NewFact.Type

export const StoredFact = Schema.Struct({ ...NewFact.fields, seq: Seq })

export type StoredFact = typeof StoredFact.Type

export const ReaderName = Schema.NonEmptyString.pipe(Schema.brand("ReaderName"))

export type ReaderName = typeof ReaderName.Type
