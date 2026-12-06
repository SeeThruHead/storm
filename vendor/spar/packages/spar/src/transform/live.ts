import { Array, Option, Schema } from "effect"
import { handlesIn, plainIn } from "./handles.ts"
import { childrenOf, everyNode, isNode } from "./services.ts"

import {
  ElementOf,
  FunctionOf,
  Identifier,
  Member,
  Property,
  Span,
  isAnyType,
  isArray,
  isAttribute,
  isBinary,
  isBlock,
  isChain,
  isChange,
  isConditional,
  isContainer,
  isDrawn,
  isDeclarator,
  isElement,
  isFragment,
  isFunction,
  isIdentifier,
  isJsx,
  isLiteral,
  isLogical,
  isMapped,
  isMember,
  isMutatingCall,
  isObject,
  isPattern,
  isProperty,
  isPropsView,
  isReturn,
  isSpan,
  isSpread,
  isStateCall,
  isUnary,
  isViewLive,
  isViewOf,
  operandsOf,
  testsOf,
  unwrapped,
  viewOf,
} from "./syntax.ts"
import type { Spanned } from "./syntax.ts"

export type Edit = { readonly at: number; readonly end?: number; readonly text: string }

export type Rule =
  | "prop-read-once"
  | "effect-in-a-hole"
  | "view-of-needs-a-function"
  | "row-without-a-key"
  | "row-not-followed"

export type Problem = readonly [Rule, number]

type Found = {
  readonly edits: ReadonlyArray<Edit>
  readonly problems: ReadonlyArray<Problem>
  readonly drawn: ReadonlyArray<number>
}

type Read = {
  readonly start: number
  readonly end: number
  readonly shorthand: boolean
  readonly use: Use
  readonly constant?: string
}

type Use = "value" | "argument" | "handle" | "item"

const nothing: Found = { edits: [], problems: [], drawn: [] }

const both = (left: Found, right: Found): Found => ({
  edits: [...left.edits, ...right.edits],
  problems: [...left.problems, ...right.problems],
  drawn: [...left.drawn, ...right.drawn],
})

const all = (found: ReadonlyArray<Found>): Found => found.reduce(both, nothing)

const problem = (rule: Rule, at: number): Found => ({ ...nothing, problems: [[rule, at]] })

type Constant = { readonly root: string; readonly path: string; readonly name: string }

type Props = {
  readonly whole: Option.Option<string>
  readonly locals: ReadonlySet<string>
  readonly constants: ReadonlyArray<Constant>
  readonly handles: ReadonlySet<string>
  readonly plain: ReadonlySet<string>
  readonly items: ReadonlySet<string>
}

type Reads = {
  readonly reads: ReadonlyArray<Read>
  readonly problems: ReadonlyArray<Problem>
}

const unread: Reads = { reads: [], problems: [] }

const readsAll = (found: ReadonlyArray<Reads>): Reads => ({
  reads: found.flatMap(({ reads }) => reads),
  problems: found.flatMap(({ problems }) => problems),
})

const namesIn = (pattern: unknown): ReadonlyArray<string> =>
  everyNode(pattern).flatMap((node) => (isIdentifier(node) ? [node.name] : []))

const boundIn = (params: ReadonlyArray<unknown>, body: unknown): ReadonlyArray<string> => [
  ...params.flatMap(namesIn),
  ...everyNode(body).flatMap((node) => (isDeclarator(node) ? namesIn(node.id) : [])),
]

const without = (props: Props, names: ReadonlyArray<string>): Props => ({
  whole: Option.filter(props.whole, (name) => !names.includes(name)),
  locals: new Set([...props.locals].filter((name) => !names.includes(name))),
  constants: props.constants.filter(({ root }) => !names.includes(root)),
  handles: new Set([...props.handles].filter((path) => !names.includes(rootOfPath(path)))),
  plain: new Set([...props.plain].filter((path) => !names.includes(rootOfPath(path)))),
  items: new Set([...props.items].filter((name) => !names.includes(name))),
})

const rootOfPath = (path: string): string => path.replace(/\..*$/, "")

const isWhole = (props: Props, node: unknown): boolean =>
  isIdentifier(node) && Option.contains(props.whole, node.name)

const useOf = ({ handles, plain, items }: Props, node: unknown): Use => {
  const path = pathOf(node)
  if (handles.has(path)) return "handle"
  if (plain.has(path)) return "value"

  return items.has(path) ? "item" : "argument"
}

const readOf = (props: Props, node: unknown, start: number, end: number): Reads => ({
  reads: [{ start, end, shorthand: false, use: useOf(props, node) }],
  problems: [],
})

const readsOfMember = (props: Props, node: Schema.Schema.Type<typeof Member>): Reads => {
  if (isWhole(props, node.object) && !node.computed)
    return readOf(props, node, node.start, node.end)

  return readsAll([
    asValue([node.object], readsWithin(props, node.object)),
    node.computed ? asValue([node.property], readsWithin(props, node.property)) : unread,
  ])
}

const isLocal = (props: Props, node: unknown): node is typeof Identifier.Type =>
  isIdentifier(node) && props.locals.has(node.name)

const shortened = ({ reads, problems }: Reads): Reads => ({
  reads: reads.map((read) => ({ ...read, shorthand: true })),
  problems,
})

const readsOfProperty = (props: Props, node: Schema.Schema.Type<typeof Property>): Reads => {
  if (node.shorthand) return shortened(readsWithin(props, node.value))

  return readsAll([
    node.computed ? readsWithin(props, node.key) : unread,
    readsWithin(props, node.value),
  ])
}

const pathOf = (node: unknown): string => {
  if (isIdentifier(node)) return node.name
  if (!isMember(node) || node.computed || !isIdentifier(node.property)) return ""

  const object = pathOf(node.object)

  return object === "" ? "" : `${object}.${node.property.name}`
}

const constantAt = (props: Props, node: unknown): Option.Option<Reads> => {
  if (props.constants.length === 0 || !isSpan(node)) return Option.none()

  const path = pathOf(node)

  return Option.map(
    Array.findFirst(props.constants, (constant) => constant.path === path),
    ({ name }) => ({
      reads: [
        {
          start: node.start,
          end: endOf(node),
          shorthand: false,
          use: "item",
          constant: name,
        },
      ],
      problems: [],
    }),
  )
}

const endOf = (node: typeof Span.Type): number =>
  isIdentifier(node) ? node.start + node.name.length : node.end

const readsWithin = (props: Props, node: unknown): Reads => {
  if (!isNode(node) || isAnyType(node)) return unread

  const constant = constantAt(props, node)
  if (Option.isSome(constant)) return constant.value
  if (isMember(node)) return readsOfMember(props, node)
  if (isProperty(node)) return readsOfProperty(props, node)
  if (isWhole(props, node)) return { reads: [], problems: [["prop-read-once", node.start]] }
  if (isLocal(props, node)) return readOf(props, node, node.start, node.start + node.name.length)
  if (isFunction(node))
    return readsWithin(without(props, boundIn(node.params, node.body)), node.body)

  const inside = readsAll(childrenOf(node).map((child) => readsWithin(props, child)))
  if (isStateCall(node)) return used(node.arguments.flatMap(placesIn), "handle", inside)

  return asValue(valuesOf(node), inside)
}

const placesIn = (given: unknown): ReadonlyArray<unknown> => {
  const node = unwrapped(given)
  if (isArray(node)) return node.elements.flatMap(placesIn)
  if (!isObject(node)) return [node]

  return node.properties.filter(isProperty).flatMap(({ value }) => placesIn(value))
}

const valuesOf = (node: unknown): ReadonlyArray<unknown> => {
  if (isBinary(node)) return [node.left, node.right]

  return isUnary(node) ? [node.argument] : testsOf(node)
}

const used = (places: ReadonlyArray<unknown>, use: Use, { reads, problems }: Reads): Reads => {
  const spans = places.map(unwrapped).filter(isSpan)

  return {
    reads: reads.map((read) =>
      read.use === "argument" && spans.some((span) => isBare([read], span))
        ? { ...read, use }
        : read,
    ),
    problems,
  }
}

const asValue = (places: ReadonlyArray<unknown>, reads: Reads): Reads =>
  used(places, "value", reads)

const asDep = (reads: ReadonlyArray<Read>, name: string): string => {
  const uses = new Set(reads.map(({ use }) => use))
  if (uses.size === 0 || uses.has("item")) return name

  return uses.has("argument") ? `${runtime}.argument(${name})` : `${runtime}.value(${name})`
}

const isLive = ({ constant }: Read): boolean => constant === undefined

const readsIn = (props: Props, node: unknown): Reads => {
  const { reads, problems } = readsWithin(props, node)

  return { reads: reads.filter(({ use }) => use !== "handle"), problems }
}

const replaced = (
  source: string,
  span: { readonly start: number; readonly end: number },
  reads: ReadonlyArray<Read>,
  as: (text: string, read: Read) => string,
): string =>
  reads
    .toSorted((left, right) => right.start - left.start)
    .reduce(
      (text, read) => {
        const name = source.slice(read.start, read.end)
        const value = read.constant ?? as(name, read)
        const next = read.shorthand ? `${name}: ${value}` : value

        return text.slice(0, read.start - span.start) + next + text.slice(read.end - span.start)
      },
      source.slice(span.start, span.end),
    )

const runtime = "__sparLive"

const changesIn = (node: unknown): ReadonlyArray<Problem> =>
  everyNode(node).flatMap((inner) =>
    isNode(inner) && (isChange(inner) || isMutatingCall(inner))
      ? [["effect-in-a-hole", inner.start] as const]
      : [],
  )

type View = { readonly source: string; readonly props: Props }

const isBare = (reads: ReadonlyArray<Read>, span: Spanned): boolean =>
  reads.some(({ start, end }) => start === span.start && end === span.end)

type Text = { readonly text: Option.Option<string>; readonly problems: ReadonlyArray<Problem> }

const holeOf = (
  view: View,
  reads: ReadonlyArray<Read>,
  bodyWith: (local: (name: string) => string) => string,
): string => {
  const names = Array.dedupe(
    reads.filter(isLive).map(({ start, end }) => view.source.slice(start, end)),
  )
  const local = (name: string): string => `__spar${names.indexOf(name)}`

  const deps = names.map((name) =>
    asDep(
      reads.filter(({ start, end }) => view.source.slice(start, end) === name),
      name,
    ),
  )

  return `${runtime}.hole([${deps.join(", ")}], (${names.map(local).join(", ")}) => (${bodyWith(local)}))`
}

const computed = (view: View, node: Spanned & { readonly type: string }): Text => {
  const { reads, problems } = readsIn(view.props, node)
  if (reads.length === 0) return { text: Option.none(), problems }
  if (!reads.some(isLive))
    return { text: Option.some(replaced(view.source, node, reads, String)), problems }
  if (isBare(reads, node)) return { text: Option.none(), problems }

  return {
    text: Option.some(holeOf(view, reads, (local) => replaced(view.source, node, reads, local))),
    problems: [...problems, ...changesIn(node)],
  }
}

const hasJsx = (node: unknown): boolean => everyNode(node).some(isJsx)

type Choice = {
  readonly tests: ReadonlyArray<Spanned>
  readonly arms: ReadonlyArray<Spanned & { readonly type: string }>
  readonly pick: (textOf: (test: Spanned) => string, armOf: (arm: Spanned) => number) => string
}

const isEmpty = (node: { readonly type: string }): boolean => {
  if (isLiteral(node)) return node.value === null || node.value === false

  return isIdentifier(node) && node.name === "undefined"
}

const leaf = (node: Spanned & { readonly type: string }): Choice =>
  isEmpty(node) ? empty : { tests: [], arms: [node], pick: (_textOf, armOf) => String(armOf(node)) }

const empty: Choice = { tests: [], arms: [], pick: () => "-1" }

const choiceIn = (node: Spanned & { readonly type: string }): Choice =>
  Option.getOrElse(choiceOf(node), () => leaf(node))

const choiceOf = (given: unknown): Option.Option<Choice> => {
  const node = unwrapped(given)
  if (!hasJsx(node)) return Option.none()
  if (isConditional(node))
    return Option.some(either(node.test, choiceIn(node.consequent), choiceIn(node.alternate)))
  if (isLogical(node) && node.operator === "&&")
    return Option.some(either(node.left, choiceIn(node.right), empty))

  return Option.none()
}

const either = (test: Spanned, then: Choice, otherwise: Choice): Choice => ({
  tests: [test, ...then.tests, ...otherwise.tests],
  arms: [...then.arms, ...otherwise.arms],
  pick: (textOf, armOf) =>
    `(${textOf(test)}) ? ${then.pick(textOf, armOf)} : ${otherwise.pick(textOf, armOf)}`,
})

export const applied = (source: string, span: Spanned, edits: ReadonlyArray<Edit>): string =>
  edits
    .toSorted((left, right) => right.at - left.at)
    .reduce(
      (text, edit) =>
        text.slice(0, edit.at - span.start) +
        edit.text +
        text.slice((edit.end ?? edit.at) - span.start),
      source.slice(span.start, span.end),
    )

const armIn = (view: View, arm: Spanned & { readonly type: string }): Found => {
  const node = unwrapped(arm)
  if (!isJsx(node) || !isSpan(node)) return childOf(view, arm)

  const inside = drawnIn(view, node)

  return { ...inside, drawn: [...inside.drawn, node.start] }
}

const chosen = (view: View, span: Spanned, choice: Choice): Found => {
  const tests = choice.tests.map((test) => ({ test, ...readsIn(view.props, test) }))
  const reads = tests.flatMap((each) => asValue(operandsOf(each.test), each).reads)
  const arms = choice.arms.map((arm) => ({ arm, inside: armIn(view, arm) }))
  const within = (test: Spanned) =>
    reads.filter(({ start, end }) => start >= test.start && end <= test.end)
  const index = holeOf(view, reads, (local) =>
    choice.pick(
      (test) => replaced(view.source, test, within(test), local),
      (arm) => choice.arms.findIndex(({ start }) => start === arm.start),
    ),
  )
  const drawn = arms.map(({ arm, inside }) => `() => (${applied(view.source, arm, inside.edits)})`)

  return {
    edits: [
      { at: span.start, end: span.end, text: `${runtime}.choose(${index}, [${drawn.join(", ")}])` },
    ],
    problems: [
      ...tests.flatMap(({ test, problems }) => [...problems, ...changesIn(test)]),
      ...arms.flatMap(({ inside }) => inside.problems),
    ],
    drawn: arms.flatMap(({ inside }) => inside.drawn),
  }
}

const atTheTime = (view: View, node: Spanned & { readonly type: string }): Text => {
  const { reads, problems } = readsIn(view.props, node)
  if (reads.length === 0 || isBare(reads.filter(isLive), node))
    return { text: Option.none(), problems }

  return {
    text: Option.some(
      replaced(view.source, node, reads, (name, read) => `${runtime}.now(${asDep([read], name)})`),
    ),
    problems,
  }
}

const handledAt = (view: View, node: Spanned & { readonly type: string }): Text => {
  const read = atTheTime(view, node)
  if (isFunction(node)) return read

  return {
    ...read,
    text: Option.map(read.text, (text) => `${runtime}.handler(() => (${text}))`),
  }
}

const actedAt = (view: View, node: Spanned & { readonly type: string }): Text => {
  const read = atTheTime(view, node)
  if (isFunction(node)) return read

  const names = Array.dedupe(
    readsIn(view.props, node)
      .reads.filter(isLive)
      .map(({ start, end }) => view.source.slice(start, end)),
  )

  return {
    ...read,
    text: Option.map(read.text, (text) => `${runtime}.act([${names.join(", ")}], () => (${text}))`),
  }
}

const handedOver = (view: View, node: unknown): Option.Option<Text> => {
  if (!isViewLive(node)) return Option.none()

  const [value] = node.arguments
  const inner = computed(view, value)
  const text = Option.getOrElse(inner.text, () => view.source.slice(value.start, value.end))

  return Option.some({ ...inner, text: Option.some(`${runtime}.handed(${text})`) })
}

const found = ({ start, end }: Spanned, { text, problems }: Text): Found => ({
  drawn: [],
  edits: Option.match(text, {
    onNone: () => [],
    onSome: (now) => [{ at: start, end, text: now }],
  }),
  problems,
})

const valueOf = (view: View, node: Spanned & { readonly type: string }): Text =>
  Option.getOrElse(handedOver(view, node), () =>
    isFunction(node) ? atTheTime(view, node) : computed(view, node),
  )

const jsxIn = (view: View, node: Spanned & { readonly type: string }): Option.Option<Found> =>
  Option.orElse(
    Option.map(listedIn(node), (list) => listed(view, node, list)),
    () => Option.map(choiceOf(node), (choice) => chosen(view, node, choice)),
  )

const childOf = (view: View, node: Spanned & { readonly type: string }): Found => {
  const drawn = jsxIn(view, node)
  if (Option.isSome(drawn)) return drawn.value
  if (!isArray(node)) return found(node, valueOf(view, node))

  return all(node.elements.filter(isSpan).map((element) => childOf(view, element)))
}

type Listed = {
  readonly list: Spanned & { readonly type: string }
  readonly row: typeof FunctionOf.Type
}

const unchained = (given: unknown): unknown => {
  const node = unwrapped(given)

  return isChain(node) ? unwrapped(node.expression) : node
}

const listedIn = (given: unknown): Option.Option<Listed> => {
  const node = unchained(given)
  if (!isMapped(node)) return Option.none()

  const [row] = node.arguments
  if (!isFunction(row) || !hasJsx(row.body) || hasJsx(node.callee.object)) return Option.none()

  return Option.some({ list: node.callee.object, row })
}

const rootOf = (body: unknown): unknown => {
  if (!isBlock(body)) return unwrapped(body)

  const [only, ...others] = body.body

  return isReturn(only) && others.length === 0 ? unwrapped(only.argument) : undefined
}

const keyIn = (source: string, element: typeof ElementOf.Type): Option.Option<KeyGiven> =>
  Array.findFirst(element.openingElement.attributes, Option.liftPredicate(isAttribute)).pipe(
    Option.flatMap(() =>
      Array.findFirst(element.openingElement.attributes, (attribute) =>
        isAttribute(attribute) && source.slice(attribute.name.start, attribute.name.end) === "key"
          ? Option.some(attribute)
          : Option.none(),
      ),
    ),
    Option.flatMap((attribute) =>
      isContainer(attribute.value) && isSpan(attribute)
        ? Option.some({ attribute, expression: attribute.value.expression })
        : Option.none(),
    ),
  )

type KeyGiven = {
  readonly attribute: Spanned
  readonly expression: Spanned & { readonly type: string }
}

type RowItem = {
  readonly props: Props
  readonly param: string
  readonly names: ReadonlyArray<string>
  readonly fields: ReadonlyArray<readonly [string, string]>
  readonly key: string
}

const fieldIn = (property: unknown): ReadonlyArray<readonly [string, string]> => {
  if (!isProperty(property) || property.computed || !isIdentifier(property.value)) return []

  return isIdentifier(property.key) ? [[property.value.name, property.key.name]] : []
}

const itemOf = (view: View, params: ReadonlyArray<unknown>): Option.Option<RowItem> => {
  const [param, ...others] = params
  if (others.length > 0) return Option.none()
  if (isIdentifier(param)) return Option.some(itemNamed(view, param.name, [param.name], []))
  if (!isPattern(param)) return Option.none()

  const fields = param.properties.flatMap(fieldIn)
  const names = fields.map(([name]) => name)

  return fields.length === param.properties.length
    ? Option.some(itemNamed(view, "__sparItem", names, fields))
    : Option.none()
}

const itemNamed = (
  view: View,
  param: string,
  names: ReadonlyArray<string>,
  fields: RowItem["fields"],
): RowItem => {
  const outer = without(view.props, names)

  return {
    props: {
      ...outer,
      locals: new Set([...outer.locals, ...names]),
      items: new Set([...outer.items, ...names]),
    },
    param,
    names,
    fields,
    key: "__sparKey",
  }
}

const keptIn = (item: RowItem, key: KeyGiven): RowItem => {
  const path = pathOf(key.expression)
  const root = path.replace(/\..*$/, "")
  if (!item.names.includes(root)) return item

  const name = `__sparKey${key.expression.start}`

  return {
    ...item,
    key: name,
    props: { ...item.props, constants: [...item.props.constants, { root, path, name }] },
    fields: item.fields.filter(([field]) => field !== path),
  }
}

const listText = (view: View, list: Listed["list"]): string =>
  Option.getOrElse(valueOf(view, list).text, () => bareList(view, list))

const bareList = (view: View, list: Listed["list"]): string => {
  const text = view.source.slice(list.start, list.end)

  return asDep(asValue([list], readsIn(view.props, list)).reads, text)
}

const unfollowed = (rule: Rule, row: Listed["row"], at: number): Found => ({
  ...problem(rule, at),
  drawn: everyNode(row.body).flatMap((node) => (isJsx(node) && isSpan(node) ? [node.start] : [])),
})

const listed = (view: View, span: Spanned, { list, row }: Listed): Found => {
  const element = rootOf(row.body)
  const item = itemOf(view, row.params)
  if (!isElement(element) || Option.isNone(item))
    return unfollowed("row-not-followed", row, row.start)

  const key = keyIn(view.source, element)
  if (Option.isNone(key)) return unfollowed("row-without-a-key", row, element.start)

  const { attribute, expression } = key.value
  const kept = keptIn(item.value, key.value)
  const inside = drawnIn({ ...view, props: kept.props }, element)
  const edits = [
    ...inside.edits.filter(({ at }) => at < attribute.start || at >= attribute.end),
    { at: attribute.start, end: attribute.end, text: "" },
  ]
  const fields = kept.fields.map(
    ([name, field]) => `const ${name} = ${runtime}.field(${kept.param}, "${field}"); `,
  )
  const body = applied(view.source, element, edits)
  const drawn = fields.length === 0 ? `(${body})` : `{ ${fields.join("")}return (${body}) }`
  const source = listText(view, list)
  const taken = row.params.filter(isSpan).map(({ start, end }) => view.source.slice(start, end))
  const keyed = view.source.slice(expression.start, expression.end)

  return {
    edits: [
      {
        at: span.start,
        end: span.end,
        text: `${runtime}.each(${source}, (${taken.join("")}) => (${keyed}), (${kept.param}, ${kept.key}) => ${drawn})`,
      },
    ],
    problems: [
      ...valueOf(view, list).problems,
      ...inside.problems,
      ...outside({ ...view, props: without(view.props, item.value.names) }, expression).problems,
    ],
    drawn: [...inside.drawn, element.start],
  }
}

const isComponentTag = (tag: string): boolean => /^[A-Z]|\./.test(tag)

const givenTo = (view: View, tag: string, node: Spanned & { readonly type: string }): Text => {
  if (Option.isSome(handedOver(view, node)) || isFunction(node)) return valueOf(view, node)

  const value = computed(view, node)
  const { reads } = readsIn(view.props, node)
  if (!reads.some(isLive)) return value

  const text = Option.getOrElse(value.text, () => view.source.slice(node.start, node.end))

  return { ...value, text: Option.some(`${runtime}.given(${tag}, ${text})`) }
}

const eachValue = (view: View, properties: ReadonlyArray<unknown>): Found =>
  all(
    properties
      .filter(isProperty)
      .filter(({ shorthand }) => !shorthand)
      .map(({ value }) => value)
      .filter(isSpan)
      .map((value) => found(value, valueOf(view, value))),
  )

const canBeEach = (node: unknown): boolean =>
  isObject(node) && node.properties.every((property) => isProperty(property) && !property.computed)

const attributeIn = (view: View, tag: string, attribute: unknown): Found => {
  if (isSpread(attribute)) return spreadIn(view, tag, attribute.argument)
  if (!isAttribute(attribute) || !isContainer(attribute.value)) return nothing

  const name = view.source.slice(attribute.name.start, attribute.name.end)
  const node = attribute.value.expression
  if (/^on[A-Z]/.test(name))
    return found(node, isComponentTag(tag) ? actedAt(view, node) : handledAt(view, node))
  const drawn = jsxIn(view, node)
  if (Option.isSome(drawn)) return drawn.value
  if (isComponentTag(tag) && name !== "key") return found(node, givenTo(view, tag, node))
  if (isObject(node) && canBeEach(node)) return eachValue(view, node.properties)

  return found(node, valueOf(view, node))
}

const spreadIn = (view: View, tag: string, node: Spanned & { readonly type: string }): Found => {
  if (!isWhole(view.props, node)) return found(node, computed(view, node))
  if (!isComponentTag(tag)) return nothing

  const text = `${runtime}.givenAll(${tag}, ${view.source.slice(node.start, node.end)})`

  return { ...nothing, edits: [{ at: node.start, end: node.end, text }] }
}

const drawnIn = (view: View, node: unknown): Found => {
  if (isContainer(node)) return childOf(view, node.expression)
  if (isFragment(node)) return all(node.children.map((child) => drawnIn(view, child)))
  if (!isElement(node)) return nothing

  const { name, attributes } = node.openingElement
  const tag = view.source.slice(name.start, name.end)

  return all([
    ...attributes.map((attribute) => attributeIn(view, tag, attribute)),
    ...node.children.map((child) => drawnIn(view, child)),
  ])
}

const jsxWithin = (view: View, node: unknown): Found => {
  if (!isNode(node)) return nothing
  if (isJsx(node)) return drawnIn(view, node)
  if (!isFunction(node)) return all(childrenOf(node).map((child) => jsxWithin(view, child)))

  return jsxWithin(
    { ...view, props: without(view.props, boundIn(node.params, node.body)) },
    node.body,
  )
}

const outside = (view: View, node: unknown): Found => {
  const { reads, problems } = readsIn(view.props, node)
  const drawn = everyNode(node).filter(isJsx).filter(isSpan)
  const isOnce = (at: number): boolean => !drawn.some(({ start, end }) => at >= start && at < end)
  const inside = jsxWithin(view, node)

  return {
    ...inside,
    problems: [
      ...reads
        .filter(isLive)
        .filter(({ start }) => isOnce(start))
        .map(({ start }) => ["prop-read-once", start] as const),
      ...problems.filter(([, at]) => isOnce(at)),
      ...inside.problems,
    ],
  }
}

const rootIn = (view: View, node: unknown): Found =>
  isJsx(node) || !isSpan(node) ? drawnIn(view, node) : childOf(view, node)

const bodyOf = (view: View, body: unknown): Found => {
  if (isDrawn(body)) return rootIn(view, unwrapped(body))
  if (!isBlock(body)) return outside(view, body)

  return all(
    body.body.map((statement) =>
      isReturn(statement) && isDrawn(statement.argument)
        ? rootIn(view, unwrapped(statement.argument))
        : outside(view, statement),
    ),
  )
}

const simple = (property: unknown): ReadonlyArray<string> =>
  isProperty(property) && isIdentifier(property.value) ? [property.value.name] : []

const propsOf = (param: unknown): Option.Option<Props> => {
  if (param === undefined)
    return Option.some({
      whole: Option.none(),
      locals: new Set(),
      constants: [],
      handles: new Set(),
      plain: new Set(),
      items: new Set(),
    })
  if (isIdentifier(param))
    return Option.some({
      whole: Option.some(param.name),
      locals: new Set(),
      constants: [],
      handles: new Set(),
      plain: new Set(),
      items: new Set(),
    })
  if (!isPattern(param)) return Option.none()

  const names = param.properties.flatMap(simple)

  return names.length === param.properties.length
    ? Option.some({
        whole: Option.none(),
        locals: new Set(names),
        constants: [],
        handles: new Set(),
        plain: new Set(),
        items: new Set(),
      })
    : Option.none()
}

const viewIn = (
  source: string,
  handles: (node: object) => ReadonlySet<string>,
  node: object,
): Found => {
  const seen = viewOf(node)
  if (Option.isNone(seen)) return given(node)

  const { params, body } = seen.value
  const [param] = params

  return Option.match(propsOf(param), {
    onNone: () => all([param].filter(isSpan).map(({ start }) => problem("prop-read-once", start))),
    onSome: (props) =>
      both(
        given(node),
        bodyOf({ source, props: { ...props, handles: handles(node), plain: plainIn(node) } }, body),
      ),
  })
}

const isComponentName = (node: unknown): boolean => isIdentifier(node) && isComponentTag(node.name)

const given = (node: object): Found => {
  if (!isViewOf(node) && !isPropsView(node)) return nothing

  const [draw] = node.arguments
  if (isViewOf(node) && isComponentName(draw)) return nothing
  if (!isFunction(draw)) return problem("view-of-needs-a-function", draw.start)

  return { ...nothing, edits: [{ at: draw.end, text: ", true" }] }
}

export const liveIn = (source: string, program: unknown): Found => {
  const handles = handlesIn(program)

  return all(everyNode(program).map((node) => viewIn(source, handles, node)))
}

export const imported = (code: string): string =>
  code.includes(`${runtime}.`) ? `import * as ${runtime} from "spar/live"; ` : ""
