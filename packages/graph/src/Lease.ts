import type { NodeName } from "@storm/kernel/Ids.ts"
import { DateTime, HashMap, Option } from "effect"
import type { Leased, LeaseTerm } from "./Queue.ts"

export type Verdict = "renew" | "lapse" | "wait"

export type Progress = HashMap.HashMap<NodeName, DateTime.Utc>

const millis = DateTime.toEpochMillis

const at = (epochMillis: number): DateTime.Utc => DateTime.makeUnsafe(epochMillis)

export const halfway = (term: LeaseTerm): DateTime.Utc => at((millis(term.since) + millis(term.until)) / 2)

export const renewedUntil = (term: LeaseTerm, now: DateTime.Utc): DateTime.Utc =>
  at(millis(now) + millis(term.until) - millis(term.since))

const progressedSince = (progress: Progress, holder: NodeName, since: DateTime.Utc): boolean =>
  Option.exists(HashMap.get(progress, holder), (last) => DateTime.isGreaterThan(last, since))

export const verdict = (leased: Leased, progress: Progress, now: DateTime.Utc): Verdict => {
  if (DateTime.isLessThan(now, halfway(leased.term))) return "wait"

  if (progressedSince(progress, leased.holder, leased.term.since)) return "renew"

  if (DateTime.isGreaterThanOrEqualTo(now, leased.term.until)) return "lapse"

  return "wait"
}

export const nextLook = (leased: Leased, now: DateTime.Utc): DateTime.Utc =>
  DateTime.isLessThan(now, halfway(leased.term)) ? halfway(leased.term) : leased.term.until

export const firstLook = (all: ReadonlyArray<Leased>, now: DateTime.Utc): Option.Option<DateTime.Utc> =>
  all.reduce<Option.Option<DateTime.Utc>>(
    (earliest, leased) =>
      Option.some(
        Option.match(earliest, {
          onNone: () => nextLook(leased, now),
          onSome: (soonest) => DateTime.min(soonest, nextLook(leased, now))
        })
      ),
    Option.none()
  )
