import { spriteArt } from "./sprites.ts"
import type { SpriteName } from "./sprites.ts"

export type { SpriteName } from "./sprites.ts"

export type CharacterSet = {
  readonly name: string
  readonly characters: ReadonlyArray<SpriteName>
}

export const characterSets = {
  storm: {
    name: "Mega Man",
    characters: [
      "flash",
      "cut",
      "guts",
      "ice",
      "bomb",
      "fire",
      "air",
      "bubble",
      "crash",
      "elec",
      "heat",
      "magnet",
      "metal",
      "quick",
      "wood"
    ]
  },
  homelab: { name: "Pokemon", characters: ["porygon", "magnemite", "machop"] },
  media: { name: "Nintendo", characters: ["mario", "luigi", "link"] },
  research: { name: "Final Fantasy jobs", characters: ["blackmage", "scholar", "thief"] },
  atlas: { name: "Street Fighter II", characters: ["guile", "chunli", "dhalsim", "blanka"] },
  beacon: { name: "Sonic", characters: ["sonic", "tails", "knuckles", "supersonic"] }
} as const satisfies Readonly<Record<string, CharacterSet>>

const namedCharacters: Partial<Readonly<Record<SpriteName, string>>> = {
  porygon: "Porygon",
  magnemite: "Magnemite",
  machop: "Machop",
  mario: "Mario",
  luigi: "Luigi",
  link: "Link",
  blackmage: "Black Mage",
  scholar: "Scholar",
  thief: "Thief",
  guile: "Guile",
  chunli: "Chun-Li",
  dhalsim: "Dhalsim",
  blanka: "Blanka",
  sonic: "Sonic",
  tails: "Tails",
  knuckles: "Knuckles",
  supersonic: "Super Sonic"
}

export const characterName = (sprite: SpriteName): string =>
  namedCharacters[sprite] ?? `${sprite.slice(0, 1).toUpperCase()}${sprite.slice(1)} Man`

export const spriteUrl = (sprite: SpriteName): string => spriteArt[sprite]

export const allCharacters: ReadonlyArray<SpriteName> = Object.values(characterSets).flatMap((set) => set.characters)
