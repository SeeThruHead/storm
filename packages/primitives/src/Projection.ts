import { Schema } from "effect"
import type { StoredFact } from "./Fact.ts"

export const ProjectionName = Schema.NonEmptyString.pipe(Schema.brand("ProjectionName"))

export type ProjectionName = typeof ProjectionName.Type

export type Projection<S> = {
  readonly name: ProjectionName
  readonly state: Schema.Codec<S, Schema.Json>
  readonly initial: S
  readonly step: (state: S, fact: StoredFact) => S
}

export const make = <S>(projection: Projection<S>): Projection<S> => projection

export const replay = <S>(projection: Projection<S>, facts: ReadonlyArray<StoredFact>): S =>
  facts.reduce(projection.step, projection.initial)
