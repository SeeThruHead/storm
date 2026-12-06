import { Array, Equivalence, Option, Schema } from "effect"

export const Sha = Schema.String.check(Schema.isPattern(/^[0-9a-f]{7,40}$/)).pipe(Schema.brand("Sha"))
export type Sha = typeof Sha.Type

export const History = Schema.Array(Sha)
export type History = typeof History.Type

export const kept = 5

export const deployed = (history: History, sha: Sha): History => [...history.filter((past) => past !== sha), sha]

export const rolledBack = (history: History, from: Sha): History => history.filter((past) => past !== from)

export const previous = (history: History, current: Sha): Option.Option<Sha> =>
  Option.flatMap(
    Array.findFirstIndex(history, (past) => past === current),
    (at) => Array.get(history, at - 1)
  )

export const prunable = (
  history: History,
  present: ReadonlyArray<string>,
  current: Option.Option<Sha>,
  running: ReadonlyArray<Sha>
): ReadonlyArray<string> => {
  const keep = new Set<string>([...history.slice(-kept), ...Option.toArray(current), ...running])
  return present.filter((name) => !keep.has(name))
}

export const instanceOf = (holder: string, unit: string): Option.Option<string> =>
  unit.startsWith(`${holder}@`) && unit.endsWith(".service")
    ? Option.some(unit.slice(holder.length + 1, -".service".length))
    : Option.none()

export const strayHolders = (enabled: ReadonlyArray<string>, holder: string, keep: Sha): ReadonlyArray<string> =>
  enabled.flatMap((unit) => Option.toArray(instanceOf(holder, unit))).filter((instance) => instance !== keep)

export type UnitFiles = {
  readonly name: string
  readonly installed: Option.Option<string>
  readonly release: Option.Option<string>
}

const sameText = Option.makeEquivalence(Equivalence.String)

const matches = (unit: UnitFiles): boolean => Option.isSome(unit.release) && sameText(unit.installed, unit.release)

export const drifted = (units: ReadonlyArray<UnitFiles>): ReadonlyArray<string> =>
  units.filter((unit) => !matches(unit)).map((unit) => unit.name)
