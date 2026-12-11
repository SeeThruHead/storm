import { DateTime, Duration, Schema } from "effect"

export const Arrival = Schema.Literals(["graph", "terminals", "preferences"])

export type Arrival = typeof Arrival.Type

export const Press = Schema.Struct({
  seq: Schema.Int,
  key: Schema.String,
  at: Schema.DateTimeUtc
})

export type Press = typeof Press.Type

export type Settled = {
  readonly run: ReadonlyArray<Press>
  readonly refused: ReadonlyArray<Press>
  readonly kept: ReadonlyArray<Press>
}

export const waitLimit = Duration.seconds(10)

const nothingSettled: Settled & { readonly blocked: boolean } = { run: [], refused: [], kept: [], blocked: false }

const isReady = (needs: ReadonlyArray<Arrival>, arrived: ReadonlyArray<Arrival>): boolean =>
  needs.every((need) => arrived.includes(need))

const hasWaitedTooLong = (press: Press, now: DateTime.Utc): boolean =>
  DateTime.isGreaterThan(now, DateTime.addDuration(press.at, waitLimit))

export const settle = (
  queue: ReadonlyArray<Press>,
  arrived: ReadonlyArray<Arrival>,
  needsOf: (key: string) => ReadonlyArray<Arrival>,
  now: DateTime.Utc
): Settled => {
  const { run, refused, kept } = queue.reduce((settled, press) => {
    const ready = isReady(needsOf(press.key), arrived)

    if (!settled.blocked && ready) return { ...settled, run: [...settled.run, press] }

    if (!ready && hasWaitedTooLong(press, now)) return { ...settled, refused: [...settled.refused, press] }

    return { ...settled, kept: [...settled.kept, press], blocked: true }
  }, nothingSettled)

  return { run, refused, kept }
}

export const isSettled = (settled: Settled): boolean => settled.run.length > 0 || settled.refused.length > 0

export const shownKey = (key: string): string => `Ctrl+A ${key}`

export const waitingLine = (queue: ReadonlyArray<Press>, refused: Press | null): string | null => {
  const waiting = queue[0]

  if (waiting !== undefined) return `${shownKey(waiting.key)} waits for the page to load.`

  if (refused !== null) return `${shownKey(refused.key)} waited for the page to load and was not run.`

  return null
}
