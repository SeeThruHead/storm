export const maxTicks = 20

const distinct = (indexes: ReadonlyArray<number>): ReadonlyArray<number> => [...new Set(indexes)]

const evenlySpread = (count: number, max: number): ReadonlyArray<number> =>
  distinct(Array.from({ length: max }, (_, k) => Math.round((k * (count - 1)) / (max - 1))))

const nearestLoose = (picked: ReadonlyArray<number>, kept: ReadonlyArray<number>, to: number) =>
  picked
    .filter((index) => !kept.includes(index))
    .reduce<number | undefined>(
      (best, index) => (best === undefined || Math.abs(index - to) < Math.abs(best - to) ? index : best),
      undefined
    )

const makeRoomFor = (picked: ReadonlyArray<number>, kept: ReadonlyArray<number>, keep: number) => {
  if (picked.includes(keep)) return picked
  const evicted = nearestLoose(picked, kept, keep)

  return [...picked.filter((index) => index !== evicted), keep]
}

export const shownTicks = <A extends { readonly id: string }>(
  items: ReadonlyArray<A>,
  keepIds: ReadonlyArray<string>,
  max: number = maxTicks
): ReadonlyArray<A> => {
  if (items.length <= max) return items
  const last = items.length - 1
  const wanted = keepIds.map((id) => items.findIndex((item) => item.id === id)).filter((index) => index >= 0)
  const kept = distinct([0, last, ...wanted])

  return kept
    .reduce((picked, keep) => makeRoomFor(picked, kept, keep), evenlySpread(items.length, max))
    .toSorted((left, right) => left - right)
    .flatMap((index) => items.slice(index, index + 1))
}
