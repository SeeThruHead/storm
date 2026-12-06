import { characterSets } from "@storm/design-system/avatars/characters.ts"
import type { Face } from "@storm/design-system/components/Avatar.tsx"
import { Option } from "effect"

const setFor = (slice: string) =>
  Option.fromNullishOr(Object.entries(characterSets).find(([name]) => name === slice)?.[1].characters)

const spread = (name: string): number => Array.from(name).reduce((total, letter) => total + letter.charCodeAt(0), 0)

const initials = (name: string): string =>
  name
    .split(/[-\s]+/)
    .map((part) => part.slice(0, 1).toUpperCase())
    .join("")
    .slice(0, 2)

export const sliceFace = (slice: string): Face =>
  Option.match(
    Option.flatMap(setFor(slice), (characters) => Option.fromNullishOr(characters[0])),
    {
      onNone: () => ({ _tag: "Initials", initials: initials(slice), who: slice }),
      onSome: (sprite) => ({ _tag: "Sprite", sprite, who: slice })
    }
  )

export const memberFace = (slice: string, node: string): Face =>
  Option.match(
    Option.flatMap(setFor(slice), (characters) => Option.fromNullishOr(characters[spread(node) % characters.length])),
    {
      onNone: () => ({ _tag: "Initials", initials: initials(node), who: node }),
      onSome: (sprite) => ({ _tag: "Sprite", sprite, who: node })
    }
  )
