import { Duration, Effect, Stream } from "effect"

export type Step = {
  readonly at: Duration.Duration
  readonly run: Effect.Effect<void>
}

export const step = (at: Duration.Duration, run: Effect.Effect<void>): Step => ({ at, run })

const byTime = (left: Step, right: Step): number => Duration.toMillis(left.at) - Duration.toMillis(right.at)

const sequence = (steps: ReadonlyArray<Step>, end: Duration.Duration) => {
  const ordered = steps.toSorted(byTime)

  const timed = ordered.map((current, index) => ({
    run: current.run,
    wait: Duration.subtract(current.at, ordered[index - 1]?.at ?? Duration.zero)
  }))

  const rest = Duration.max(Duration.zero, Duration.subtract(end, ordered.at(-1)?.at ?? Duration.zero))

  return Effect.andThen(
    Effect.forEach(timed, ({ run, wait }) => Effect.andThen(Effect.sleep(wait), run), { discard: true }),
    Effect.sleep(rest)
  )
}

export const play = (steps: ReadonlyArray<Step>) => Effect.forkScoped(sequence(steps, Duration.zero))

export const cycle = (period: Duration.Duration, steps: ReadonlyArray<Step>) =>
  Effect.forkScoped(Effect.forever(sequence(steps, period)))

export const appended = <A, E, R>(snapshots: Stream.Stream<ReadonlyArray<A>, E, R>): Stream.Stream<A, E, R> =>
  snapshots.pipe(
    Stream.mapAccum(
      () => 0,
      (seen: number, all: ReadonlyArray<A>) => [all.length, all.slice(seen)] as const
    )
  )
