import { Option, Schema } from "effect"
import {
  isFunction,
  isIdentifier,
  isPattern,
  isProperty,
  testsOf,
  unwrapped,
  viewOf,
} from "./syntax.ts"
import { childrenOf, everyNode, isNode } from "./services.ts"

const Named = Schema.Struct({ name: Schema.String })

const isReference = Schema.is(
  Schema.Struct({ type: Schema.Literal("TSTypeReference"), typeName: Schema.Unknown }),
)

const isNamed = Schema.is(Named)

const isStateType = Schema.is(
  Schema.Struct({
    left: Schema.Struct({ name: Schema.Literals(["UiState", "Reactive"]) }),
    right: Schema.Struct({ name: Schema.Literals(["UiState", "Reactive", "Derived"]) }),
  }),
)

const isMembers = Schema.is(
  Schema.Struct({
    type: Schema.Literal("TSTypeLiteral"),
    members: Schema.Array(Schema.Unknown),
  }),
)

const isSignature = Schema.is(
  Schema.Struct({
    type: Schema.Literal("TSPropertySignature"),
    key: Named,
    typeAnnotation: Schema.Struct({ typeAnnotation: Schema.Unknown }),
  }),
)

const isAlias = Schema.is(
  Schema.Struct({
    type: Schema.Literal("TSTypeAliasDeclaration"),
    id: Named,
    typeAnnotation: Schema.Unknown,
  }),
)

const isAnnotated = Schema.is(
  Schema.Struct({ typeAnnotation: Schema.Struct({ typeAnnotation: Schema.Unknown }) }),
)

const isHandleType = (program: unknown, type: unknown): boolean => {
  if (!isReference(type)) return false
  if (isNamed(type.typeName)) return isHandleName(program, type.typeName.name)

  return isStateType(type.typeName)
}

const isHandleName = (program: unknown, name: string): boolean => {
  if (name === "UiState" || name === "Reactive") return true

  return everyNode(program).some(
    (node) => isAlias(node) && node.id.name === name && isHandleType(program, node.typeAnnotation),
  )
}

const membersOf = (program: unknown, type: unknown): ReadonlyArray<unknown> => {
  if (isMembers(type)) return type.members
  if (!isReference(type) || !isNamed(type.typeName)) return []

  const { name } = type.typeName

  return everyNode(program).flatMap((node) =>
    isAlias(node) && node.id.name === name && isMembers(node.typeAnnotation)
      ? node.typeAnnotation.members
      : [],
  )
}

const annotated = (program: unknown, param: unknown): ReadonlyArray<string> =>
  isAnnotated(param)
    ? membersOf(program, param.typeAnnotation.typeAnnotation).flatMap((member) =>
        isSignature(member) && isHandleType(program, member.typeAnnotation.typeAnnotation)
          ? [member.key.name]
          : [],
      )
    : []

const isStateMade = Schema.is(
  Schema.Struct({
    type: Schema.Literal("YieldExpression"),
    argument: Schema.Struct({
      type: Schema.Literal("CallExpression"),
      callee: Schema.Struct({
        object: Schema.Struct({ name: Schema.Literal("UiState") }),
        property: Schema.Struct({ name: Schema.Literal("make") }),
      }),
    }),
  }),
)

const isDeclarator = Schema.is(
  Schema.Struct({ type: Schema.Literal("VariableDeclarator"), id: Named, init: Schema.Unknown }),
)

const isReturned = Schema.is(
  Schema.Struct({
    type: Schema.Literal("ReturnStatement"),
    argument: Schema.Struct({
      type: Schema.Literal("ObjectExpression"),
      properties: Schema.Array(Schema.Unknown),
    }),
  }),
)

const isMadeWith = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("CallExpression"),
      callee: Schema.Struct({
        object: Schema.Struct({ name: Schema.Literal("Effect") }),
        property: Schema.Struct({ name: Schema.Literal("fn") }),
      }),
    }),
    arguments: Schema.NonEmptyArray(Schema.Unknown),
  }),
)

const isHandle = (made: ReadonlySet<string>, value: unknown): boolean => {
  if (isStateMade(value)) return true

  return isIdentifier(value) && made.has(value.name)
}

const returned = (build: unknown): ReadonlyArray<string> => {
  const nodes = everyNode(build)
  const made = new Set(
    nodes.flatMap((node) => (isDeclarator(node) && isStateMade(node.init) ? [node.id.name] : [])),
  )

  return nodes.flatMap((node) =>
    isReturned(node)
      ? node.argument.properties.flatMap((property) =>
          isProperty(property) && isNamed(property.key) && isHandle(made, property.value)
            ? [property.key.name]
            : [],
        )
      : [],
  )
}

const localOf = (handles: ReadonlySet<string>, property: unknown): ReadonlyArray<string> => {
  if (!isProperty(property) || !isNamed(property.key) || !isIdentifier(property.value)) return []

  return handles.has(property.key.name) ? [property.value.name] : []
}

type Known = {
  readonly whole: Option.Option<string>
  readonly names: ReadonlySet<string>
  readonly locals: ReadonlySet<string>
}

const knownIn = (param: unknown, handles: ReadonlySet<string>): Known => {
  const locals = isPattern(param)
    ? param.properties.flatMap((property) => localOf(handles, property))
    : []

  return {
    whole: isIdentifier(param) ? Option.some(param.name) : Option.none(),
    names: handles,
    locals: new Set(locals),
  }
}

const isPropRead = Schema.is(
  Schema.Struct({
    type: Schema.Literal("MemberExpression"),
    object: Named,
    property: Named,
    computed: Schema.Literal(false),
  }),
)

const isKnown = ({ whole, names, locals }: Known, test: unknown): boolean => {
  if (isIdentifier(test)) return locals.has(test.name)
  if (!isPropRead(test) || !names.has(test.property.name)) return false

  return Option.contains(whole, test.object.name)
}

const bound = (params: ReadonlyArray<unknown>): ReadonlyArray<string> =>
  params.flatMap((param) =>
    everyNode(param).flatMap((node) => (isIdentifier(node) ? [node.name] : [])),
  )

const without = (known: Known, names: ReadonlyArray<string>): Known => ({
  ...known,
  whole: Option.filter(known.whole, (name) => !names.includes(name)),
  locals: new Set([...known.locals].filter((name) => !names.includes(name))),
})

const testedIn = (known: Known, node: unknown): ReadonlyArray<number> => {
  if (!isNode(node)) return []
  if (isFunction(node)) return testedIn(without(known, bound(node.params)), node.body)

  const here = testsOf(node)
    .map(unwrapped)
    .filter((test) => isKnown(known, test))
    .filter(isNode)
    .map(({ start }) => start)

  return [...here, ...childrenOf(node).flatMap((child) => testedIn(known, child))]
}

const isState = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      object: Schema.Struct({ name: Schema.Literal("Props") }),
      property: Schema.Struct({ name: Schema.Literal("State") }),
    }),
  }),
)

const isFields = Schema.is(
  Schema.Struct({
    type: Schema.Literal("ObjectExpression"),
    properties: Schema.Array(Schema.Unknown),
  }),
)

const namedIn =
  (is: (value: unknown) => boolean) =>
  (fields: unknown): ReadonlyArray<string> =>
    isFields(fields)
      ? fields.properties.flatMap((property) =>
          isProperty(property) && isNamed(property.key) && is(property.value)
            ? [property.key.name]
            : [],
        )
      : []

const stated = namedIn(isState)

const isSchema = Schema.is(Schema.Struct({ name: Schema.Literal("Schema") }))

const hasCallee = Schema.is(Schema.Struct({ callee: Schema.Unknown }))

const hasObject = Schema.is(Schema.Struct({ object: Schema.Unknown }))

const isPlainField = (value: unknown): boolean => {
  if (hasCallee(value)) return isPlainField(value.callee)
  if (hasObject(value)) return isPlainField(value.object)

  return isSchema(value)
}

const plain = namedIn(isPlainField)

const pathsOf = ({ whole, names, locals }: Known): ReadonlySet<string> =>
  new Set([
    ...locals,
    ...Option.match(whole, {
      onNone: () => [],
      onSome: (name) => [...names].map((prop) => `${name}.${prop}`),
    }),
  ])

const knownOf = (
  program: unknown,
  node: object,
  built: ReadonlyArray<string>,
): Option.Option<readonly [Known, unknown]> =>
  Option.map(viewOf(node), ({ params, body, fields }) => {
    const [param] = params
    const handles = new Set([...built, ...annotated(program, param), ...fields.flatMap(stated)])

    return [knownIn(param, handles), body] as const
  })

const inView = (
  program: unknown,
  node: object,
  built: ReadonlyArray<string>,
): ReadonlyArray<number> =>
  Option.match(knownOf(program, node, built), {
    onNone: () => [],
    onSome: ([known, body]) => (known.names.size === 0 ? [] : testedIn(known, body)),
  })

const inComponent = (program: unknown, node: object): ReadonlyArray<number> => {
  if (!isMadeWith(node)) return []

  const [build, ...steps] = node.arguments
  const built = returned(build)

  return steps.flatMap((step) => everyNode(step).flatMap((inner) => inView(program, inner, built)))
}

const builtFor = (node: object): ReadonlyArray<readonly [object, ReadonlyArray<string>]> => {
  if (!isMadeWith(node)) return []

  const [build, ...steps] = node.arguments
  const built = returned(build)

  return steps.flatMap((step) => everyNode(step).map((inner) => [inner, built] as const))
}

export const handlesIn = (program: unknown): ((node: object) => ReadonlySet<string>) => {
  const built = new Map(everyNode(program).flatMap(builtFor))

  return (node) =>
    new Set(
      Option.toArray(knownOf(program, node, built.get(node) ?? [])).flatMap(([known]) => [
        ...pathsOf(known),
      ]),
    )
}

export const plainIn = (node: object): ReadonlySet<string> =>
  new Set(
    Option.toArray(viewOf(node)).flatMap(({ params, fields }) => [
      ...pathsOf(knownIn(params[0], new Set(fields.flatMap(plain)))),
    ]),
  )

export const handlesTested = (program: unknown): ReadonlyArray<number> => {
  const nodes = everyNode(program)

  return [
    ...new Set([
      ...nodes.flatMap((node) => inView(program, node, [])),
      ...nodes.flatMap((node) => inComponent(program, node)),
    ]),
  ]
}
