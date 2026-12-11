import type { EdgeKind, Node } from "@storm/graph/Definition.ts"

export type Kind = Node["_tag"]

export type Look = {
  readonly caption: string
  readonly icon: ReadonlyArray<string>
  readonly shape: "card" | "pill" | "screen" | "stack" | "clock" | "wave" | "steps"
}

export const looks: Readonly<Record<Kind, Look>> = {
  Agent: {
    caption: "Agent",
    shape: "card",
    icon: [
      "M6 9h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z",
      "M12 9V5",
      "M9.5 14h.01",
      "M14.5 14h.01"
    ]
  },
  Human: {
    caption: "Human",
    shape: "pill",
    icon: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21c0-4 3.6-6 8-6s8 2 8 6"]
  },
  Window: {
    caption: "Window",
    shape: "pill",
    icon: ["M4 5h16v11H9l-5 4z"]
  },
  Terminal: {
    caption: "Terminal",
    shape: "screen",
    icon: ["M5 8l4 4-4 4", "M12 17h7"]
  },
  Queue: {
    caption: "DurableQueue",
    shape: "stack",
    icon: ["M5 7h14", "M5 12h14", "M5 17h9"]
  },
  Pool: {
    caption: "Runners",
    shape: "stack",
    icon: ["M6 12a2 2 0 1 0 0-.01", "M12 12a2 2 0 1 0 0-.01", "M18 12a2 2 0 1 0 0-.01"]
  },
  Schedule: {
    caption: "Cron",
    shape: "clock",
    icon: ["M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M12 8v4l3 2"]
  },
  Channel: {
    caption: "PubSub",
    shape: "wave",
    icon: [
      "M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
      "M8.5 8.5a5 5 0 0 0 0 7",
      "M15.5 8.5a5 5 0 0 1 0 7",
      "M5.6 5.6a9 9 0 0 0 0 12.8",
      "M18.4 5.6a9 9 0 0 1 0 12.8"
    ]
  },
  Machine: {
    caption: "Workflow",
    shape: "steps",
    icon: ["M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M18 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M8 6h4a4 4 0 0 1 4 4v6"]
  },
  Group: {
    caption: "Group",
    shape: "card",
    icon: []
  }
}

export const verbs: Readonly<Record<EdgeKind, string>> = {
  talks: "talks",
  spawns: "spawns",
  takes: "takes from",
  opens: "opens",
  wakes: "wakes",
  reports: "reports to"
}

export const outlineOf = (shape: Look["shape"], x: number, y: number, width: number, height: number): string => {
  const right = x + width
  const bottom = y + height
  const middle = y + height / 2
  const notch = 12

  if (shape === "pill") return roundRect(x, y, width, height, height / 2)

  if (shape === "screen") return roundRect(x, y, width, height, 3)

  if (shape === "clock")
    return `M ${x + notch} ${y} H ${right - notch} L ${right} ${middle} L ${right - notch} ${bottom} H ${x + notch} L ${x} ${middle} Z`

  if (shape === "wave") return `M ${x + notch} ${y} H ${right} L ${right - notch} ${bottom} H ${x} Z`

  if (shape === "steps")
    return `M ${x} ${y} H ${right - notch} L ${right} ${middle} L ${right - notch} ${bottom} H ${x} L ${x + notch} ${middle} Z`

  return roundRect(x, y, width, height, 10)
}

const roundRect = (x: number, y: number, width: number, height: number, radius: number): string =>
  [
    `M ${x + radius} ${y}`,
    `H ${x + width - radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + width} ${y + radius}`,
    `V ${y + height - radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + width - radius} ${y + height}`,
    `H ${x + radius}`,
    `A ${radius} ${radius} 0 0 1 ${x} ${y + height - radius}`,
    `V ${y + radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + radius} ${y}`,
    "Z"
  ].join(" ")
