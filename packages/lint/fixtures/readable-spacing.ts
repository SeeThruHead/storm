export const total = (items: ReadonlyArray<number>) => {
  const sum = items.reduce((left, right) => left + right, 0)
  return sum / items.length
}
