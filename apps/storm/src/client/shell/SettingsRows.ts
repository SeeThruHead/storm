import { Node, Placement } from "@storm/graph/Definition.ts"
import type { Definition, Mapping, NodeKind } from "@storm/graph/Definition.ts"
import { Option, Schema } from "effect"

type Rule = Mapping["rules"][number]

export type Area = "sidebar" | "strip"

export type As = (typeof Placement.Type)["as"]

export const placementWords: Readonly<Record<As, string>> = {
  entry: "an entry",
  rollup: "part of its team's entry",
  hidden: "hidden",
  card: "a card",
  board: "a panel on the board",
  attached: "attached to its owner"
}

export const notPlaced = ""

export const asChoices = [
  { value: notPlaced, label: "not placed" },
  ...Placement.fields.as.literals.map((as) => ({ value: as, label: placementWords[as] }))
]

const levelWords = (level: string): string => (level === "slice" ? "team" : level)

const kindPlurals: Readonly<Record<NodeKind, string>> = {
  Human: "people",
  Group: "teams",
  Agent: "agents",
  Pool: "pools of agents",
  Queue: "queues",
  Machine: "state machines",
  Schedule: "schedules",
  Terminal: "terminals",
  Window: "windows",
  Channel: "channels"
}

const kindsText = (kinds: ReadonlyArray<NodeKind>): string => kinds.map((kind) => kindPlurals[kind]).join(", ")

export const ruleText = (rule: Rule): string => {
  const kinds = rule.when.kind === undefined ? "Nodes" : kindsText(rule.when.kind)
  const level = rule.when.level === undefined ? "" : ` that are a ${levelWords(rule.when.level)}`
  const under = rule.when.under === undefined ? "" : ` inside a ${levelWords(rule.when.under)}`
  const sentence = `${kinds}${level}${under}`

  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}

export const fieldName = (index: number, area: Area): string => `${area}-${index}`

const decodeAs = Schema.decodeUnknownOption(Placement.fields.as)

const placed = (rule: Rule, area: Area, value: string): Rule["place"] => {
  const { [area]: before, ...others } = rule.place

  if (value === notPlaced) return others

  return Option.match(decodeAs(value), {
    onNone: () => rule.place,
    onSome: (as) => ({ ...others, [area]: before?.as === as ? before : { as } })
  })
}

export const remapped = (mapping: Mapping, fields: Readonly<Record<string, string>>): Mapping => ({
  ...mapping,
  rules: mapping.rules.map((rule, index) => {
    const sidebar = fields[fieldName(index, "sidebar")] ?? rule.place.sidebar?.as ?? notPlaced
    const strip = fields[fieldName(index, "strip")] ?? rule.place.strip?.as ?? notPlaced

    return { ...rule, place: placed({ ...rule, place: placed(rule, "sidebar", sidebar) }, "strip", strip) }
  })
})

export const boundariesShown = (graph: Definition): ReadonlyArray<string> =>
  [
    ...new Set(Object.values(graph.nodes).flatMap((node) => (Node.isAnyOf(["Group"])(node) ? [node.boundary] : [])))
  ].toSorted()

export const defaultProcess = ""
