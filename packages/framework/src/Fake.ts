import { Duration, Effect } from "effect"

export type Step = {
  readonly at: Duration.Duration
  readonly run: Effect.Effect<void>
}

export const step = (at: Duration.Duration, run: Effect.Effect<void>): Step => ({ at, run })

const byTime = (left: Step, right: Step): number => Duration.toMillis(left.at) - Duration.toMillis(right.at)

export const play = (steps: ReadonlyArray<Step>) => {
  const ordered = steps.toSorted(byTime)
  const timed = ordered.map((current, index) => ({
    run: current.run,
    wait: Duration.subtract(current.at, ordered[index - 1]?.at ?? Duration.zero)
  }))

  return Effect.forkScoped(
    Effect.forEach(timed, ({ run, wait }) => Effect.andThen(Effect.sleep(wait), run), { discard: true })
  )
}
