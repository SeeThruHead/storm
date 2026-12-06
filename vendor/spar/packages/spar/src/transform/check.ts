import { Array, Schema } from "effect"
import { parseSync } from "oxc-parser"
import * as Diagnostics from "../Diagnostics.ts"
import { handlesTested } from "./handles.ts"
import * as Live from "./live.ts"
import { nameless } from "./nameless.ts"
import { unprovided } from "./requirements.ts"
import type { Source } from "./requirements.ts"

export type Violation = {
  readonly rule:
    | "component-without-a-name"
    | "handle-read-as-value"
    | Live.Rule
    | "jsx-only-in-views"
    | "two-spreads"
    | "spread-after-handler"
    | "jsx-inside-its-effect"
    | "no-effect-run-in-views"
    | "child-needs-a-service"
  readonly code: Diagnostics.Code
  readonly message: string
  readonly file: string
  readonly line: number
  readonly column: number
}

const isNode = Schema.is(Schema.Struct({ type: Schema.String, start: Schema.Finite }))

const isEffectCall = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      object: Schema.Struct({ name: Schema.Literal("Effect") }),
      property: Schema.Struct({ name: Schema.String.check(Schema.isStartingWith("run")) }),
    }),
  }),
)

const isListCall = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      object: Schema.Unknown,
      property: Schema.Struct({ name: Schema.Literals(["map", "flatMap", "mapBy", "reduce"]) }),
    }),
  }),
)

const isEffectModule = Schema.is(Schema.Struct({ name: Schema.Literal("Effect") }))

const buildsList = (node: unknown): boolean =>
  isListCall(node) && !isEffectModule(node.callee.object)

const jsxTypes: ReadonlySet<string> = new Set(["JSXElement", "JSXFragment"])

const codes = {
  "component-without-a-name": "SPAR_COMPONENT_WITHOUT_A_NAME",
  "handle-read-as-value": "SPAR_HANDLE_READ_AS_VALUE",
  "prop-read-once": "SPAR_PROP_READ_ONCE",
  "effect-in-a-hole": "SPAR_EFFECT_IN_A_HOLE",
  "view-of-needs-a-function": "SPAR_VIEW_OF_NEEDS_A_FUNCTION",
  "row-without-a-key": "SPAR_ROW_WITHOUT_A_KEY",
  "row-not-followed": "SPAR_ROW_NOT_FOLLOWED",
  "jsx-only-in-views": "SPAR_JSX_OUTSIDE_VIEW",
  "two-spreads": "SPAR_TWO_SPREADS",
  "spread-after-handler": "SPAR_SPREAD_AFTER_HANDLER",
  "jsx-inside-its-effect": "SPAR_JSX_BEFORE_ITS_EFFECT",
  "no-effect-run-in-views": "SPAR_EFFECT_RUN_IN_VIEW",
  "child-needs-a-service": "SPAR_CHILD_NEEDS_A_SERVICE",
} as const satisfies Record<Violation["rule"], Diagnostics.Code>

const isEagerCall = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      object: Schema.Struct({ name: Schema.Literal("Effect") }),
      property: Schema.Struct({ name: Schema.Literals(["succeed", "as"]) }),
    }),
  }),
)

const functions: ReadonlySet<string> = new Set(["ArrowFunctionExpression", "FunctionExpression"])

type Where = "view" | "hole" | "eager"

const jsxRule: Readonly<Record<Where, ReadonlyArray<Violation["rule"]>>> = {
  view: [],
  hole: ["jsx-only-in-views"],
  eager: ["jsx-inside-its-effect"],
}

const opensHole = (node: unknown, type: string): boolean =>
  type === "JSXExpressionContainer" || buildsList(node)

const whereInside = (node: unknown, type: string, where: Where): Where => {
  if (jsxTypes.has(type)) return "view"
  if (where === "hole" || opensHole(node, type)) return "hole"
  if (isEagerCall(node)) return "eager"

  return functions.has(type) ? "view" : where
}

const isOpening = Schema.is(
  Schema.Struct({
    type: Schema.Literal("JSXOpeningElement"),
    name: Schema.Struct({ name: Schema.String.check(Schema.isPattern(/^[a-z]/)) }),
    attributes: Schema.Array(Schema.Struct({ type: Schema.String })),
  }),
)

const isSpread = ({ type }: { readonly type: string }): boolean => type === "JSXSpreadAttribute"

const isBehaviour = Schema.is(
  Schema.Struct({
    type: Schema.Literal("JSXAttribute"),
    name: Schema.Struct({ name: Schema.String.check(Schema.isPattern(/^(on[A-Z]|ref$|use$)/)) }),
  }),
)

const lost = (node: unknown): ReadonlyArray<Violation["rule"]> => {
  if (!isOpening(node)) return []
  if (node.attributes.filter(isSpread).length > 1) return ["two-spreads"]

  const beforeSpread = Array.takeWhile(node.attributes, (attribute) => !isSpread(attribute))
  if (beforeSpread.length === node.attributes.length) return []

  return beforeSpread.some(isBehaviour) ? ["spread-after-handler"] : []
}

const ruleFor = (
  node: unknown,
  type: string,
  where: Where,
  isDrawn: boolean,
): ReadonlyArray<Violation["rule"]> => {
  if (jsxTypes.has(type)) return isDrawn ? [] : jsxRule[where]
  if (isEffectCall(node)) return ["no-effect-run-in-views"]

  return lost(node)
}

const visit = (
  node: unknown,
  where: Where,
  drawn: ReadonlySet<number>,
): ReadonlyArray<readonly [Violation["rule"], number]> => {
  if (!isNode(node)) return []

  const found = ruleFor(node, node.type, where, drawn.has(node.start)).map(
    (rule) => [rule, node.start] as const,
  )
  if (found.length > 0) return found

  return Object.values(node)
    .flatMap((value) => Array.ensure(value))
    .flatMap((child) => visit(child, whereInside(node, node.type, where), drawn))
}

export const locate = (
  source: string,
  offset: number,
): { readonly line: number; readonly column: number } => {
  const before = source.slice(0, offset)

  return { line: before.split("\n").length, column: offset - before.lastIndexOf("\n") }
}

const violation = (
  rule: Violation["rule"],
  file: string,
  source: string,
  offset: number,
): Violation => ({
  rule,
  code: codes[rule],
  message: `${Diagnostics.all[codes[rule]].what} ${Diagnostics.all[codes[rule]].fix}`,
  file,
  ...locate(source, offset),
})

export const checkNames = (
  file: string,
  source: string,
  known: ReadonlySet<number> = new Set(),
): ReadonlyArray<Violation> =>
  nameless(file, source)
    .filter((offset) => !known.has(offset))
    .map((offset) => violation("component-without-a-name", file, source, offset))

export const check = (file: string, source: string): ReadonlyArray<Violation> => {
  const program: unknown = parseSync(file, source).program

  const live = Live.liveIn(source, program)
  const found = visit(program, "view", new Set(live.drawn))
  const known = new Set(found.map(([, offset]) => offset))

  return [
    ...found.map(([rule, offset]) => violation(rule, file, source, offset)),
    ...checkNames(file, source, known),
    ...handlesTested(program).map((offset) =>
      violation("handle-read-as-value", file, source, offset),
    ),
    ...live.problems.map(([rule, offset]) => violation(rule, file, source, offset)),
    ...unprovided([{ file, source }]),
  ]
}

export const checkAll = (sources: ReadonlyArray<Source>): ReadonlyArray<Violation> =>
  unprovided(sources)

export const format = (
  violations: ReadonlyArray<Omit<Violation, "rule"> & { readonly rule: string }>,
): string =>
  violations
    .map(({ file, line, column, code }) =>
      Diagnostics.text(code, { at: `${file}:${line}:${column}` }),
    )
    .join("\n\n")

export const isViewFile = (path: string): boolean => /\.tsx(\?|$)/.test(path)
