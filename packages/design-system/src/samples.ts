import type { Face } from "./components/Avatar.tsx"

export const faces = {
  stormLead: { _tag: "Sprite", sprite: "guts", who: "storm-lead" },
  stormPm: { _tag: "Sprite", sprite: "cut", who: "storm-pm" },
  stormSlice: { _tag: "Sprite", sprite: "flash", who: "Storm" },
  worker: { _tag: "Sprite", sprite: "ice", who: "storm-worker-1" },
  homelab: { _tag: "Sprite", sprite: "porygon", who: "Homelab" },
  media: { _tag: "Sprite", sprite: "mario", who: "Media" },
  unknown: { _tag: "Initials", initials: "CR", who: "wt-checkout-retry" },
  shane: { _tag: "Me" },
  person: { _tag: "Person", initials: "AK", who: "Alex Kim" }
} as const satisfies Readonly<Record<string, Face>>
