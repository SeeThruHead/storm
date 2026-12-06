import { Array, Option, Schema } from "effect"
import { parseSync } from "oxc-parser"

const Node = Schema.Struct({ type: Schema.String, start: Schema.Finite, end: Schema.Finite })

const isNode = Schema.is(Node)

const Named = Schema.Struct({ type: Schema.Literal("Identifier"), name: Schema.String })

const isNamed = Schema.is(Named)

const isMember = Schema.is(
  Schema.Struct({ type: Schema.Literal("MemberExpression"), object: Named, property: Named }),
)

const isYielded = Schema.is(
  Schema.Struct({
    type: Schema.Literal("YieldExpression"),
    delegate: Schema.Literal(true),
    argument: Schema.Unknown,
  }),
)

const isDeclared = Schema.is(
  Schema.Struct({
    type: Schema.Literal("VariableDeclarator"),
    id: Named,
    init: Schema.Unknown,
  }),
)

const isCapital = (name: string): boolean => /^[A-Z]/.test(name)

const isAsked = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("MemberExpression"),
      object: Named,
      property: Schema.Struct({ name: Schema.Literals(["ask", "pages"]) }),
    }),
  }),
)

const serviceName = (argument: unknown): ReadonlyArray<string> => {
  if (isAsked(argument)) return serviceName(argument.callee.object)
  if (isNamed(argument)) return isCapital(argument.name) ? [argument.name] : []
  if (!isMember(argument)) return []
  if (!isCapital(argument.object.name) || !isCapital(argument.property.name)) return []

  return [`${argument.object.name}.${argument.property.name}`]
}

export const childrenOf = (node: object): ReadonlyArray<unknown> =>
  Object.values(node).flatMap((value) => Array.ensure(value))

const everyNode = (node: unknown): ReadonlyArray<object> =>
  isNode(node) ? [node, ...childrenOf(node).flatMap(everyNode)] : []

const yieldedIn = (node: unknown, declared: ReadonlyMap<string, unknown>): ReadonlyArray<string> =>
  everyNode(node).flatMap((inner) => {
    if (isYielded(inner)) return serviceName(inner.argument)
    if (!isNamed(inner)) return []

    return Option.match(Option.fromUndefinedOr(declared.get(inner.name)), {
      onNone: () => [],
      onSome: (init) => yieldedIn(init, new Map()),
    })
  })

const isEffectFn = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("CallExpression"),
      callee: Schema.Struct({
        type: Schema.Literal("MemberExpression"),
        object: Schema.Struct({ name: Schema.Literal("Effect") }),
        property: Schema.Struct({ name: Schema.Literal("fn") }),
      }),
    }),
    arguments: Schema.NonEmptyArray(Schema.Unknown),
  }),
)

export const isEffectComponent = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("CallExpression"),
      callee: Schema.Struct({
        object: Schema.Struct({ name: Schema.Literal("Effect") }),
        property: Schema.Struct({ name: Schema.Literal("fn") }),
      }),
      arguments: Schema.TupleWithRest(
        Schema.Tuple([
          Schema.Struct({ value: Schema.String.check(Schema.isPattern(/^[A-Z]\w*$/)) }),
        ]),
        [Schema.Unknown],
      ),
    }),
  }),
)

export const componentNeeds = (
  args: ReadonlyArray<unknown>,
  declared: ReadonlyMap<string, unknown>,
): ReadonlyArray<string> => Array.dedupe(args.flatMap((given) => yieldedIn(given, declared)))

export { everyNode, isNode, isDeclared, isNamed, isMember, isCapital }

const listed = (services: ReadonlyArray<string>): string =>
  services.map((name) => `"${name}"`).join(",")

const isExported = Schema.is(
  Schema.Struct({ type: Schema.Literal("ExportNamedDeclaration"), declaration: Schema.Unknown }),
)

const isDeclaration = Schema.is(
  Schema.Struct({
    type: Schema.Literal("VariableDeclaration"),
    declarations: Schema.Array(Schema.Unknown),
  }),
)

const declarationsIn = (statement: unknown): ReadonlyArray<unknown> => {
  if (isExported(statement)) return declarationsIn(statement.declaration)

  return isDeclaration(statement) ? statement.declarations : []
}

export const atTopLevel = (statements: ReadonlyArray<unknown>): ReadonlyMap<string, unknown> =>
  new Map(
    statements
      .flatMap(declarationsIn)
      .flatMap((node) => (isDeclared(node) ? [[node.id.name, node.init] as const] : [])),
  )

const isEffectMap = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("MemberExpression"),
      object: Schema.Struct({ name: Schema.Literal("Effect") }),
      property: Schema.Struct({ name: Schema.Literal("map") }),
    }),
    arguments: Schema.Tuple([Node]),
  }),
)

type Added = { readonly at: number; readonly text: string }

const seenBy = (step: unknown): ReadonlyArray<Added> => {
  if (!isEffectMap(step)) return []

  const [view] = step.arguments

  return [
    { at: view.start, text: "__sparComponent.seeing(" },
    { at: view.end, text: ")" },
  ]
}

const usedBy = (init: unknown, declared: ReadonlyMap<string, unknown>): ReadonlyArray<Added> =>
  everyNode(init).flatMap((node) => {
    if (!isEffectFn(node)) return []

    const services = componentNeeds(node.arguments, declared)
    const last = node.arguments.at(-1)

    const using =
      isNode(last) && services.length > 0
        ? [{ at: last.end, text: `, __sparComponent.using([${listed(services)}])` }]
        : []

    return [...node.arguments.flatMap(seenBy), ...using]
  })

export const describeServices = (file: string, source: string): string => {
  const { program } = parseSync(file, source)
  const declared = atTopLevel(program.body)
  const edits = [...declared].flatMap(([name, init]) =>
    isCapital(name) ? usedBy(init, declared) : [],
  )
  const edited = edits
    .toSorted((left, right) => right.at - left.at)
    .reduce((text, edit) => `${text.slice(0, edit.at)}${edit.text}${text.slice(edit.at)}`, source)

  return edits.length === 0
    ? edited
    : `import { Component as __sparComponent } from "spar"; ${edited}`
}

export const mentionsComponents = (source: string): boolean => source.includes("Effect.fn(")
