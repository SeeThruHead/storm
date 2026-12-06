import type { Card } from "../shell/Derive.ts"

export const cardKey = (card: Card): string => `${card.slice} ${card.node}`

export const keyParts = (key: string): { readonly slice: string; readonly node: string } => {
  const [slice = "", node = ""] = key.split(" ")
  return { slice, node }
}
