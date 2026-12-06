import { Option, Schema } from "effect"
import { isCapital, isNode } from "./services.ts"

export const Placed = { start: Schema.Finite, end: Schema.Finite }

export const Span = Schema.Struct({ type: Schema.String, ...Placed })

export const Identifier = Schema.Struct({
  type: Schema.Literal("Identifier"),
  name: Schema.String,
  ...Placed,
})

export const isIdentifier = Schema.is(Identifier)

export const ofType = (...types: ReadonlyArray<string>) => {
  const known = new Set(types)

  return (node: unknown): boolean => isNode(node) && known.has(node.type)
}

export const isFunction = Schema.is(
  Schema.Struct({
    type: Schema.Literals(["ArrowFunctionExpression", "FunctionExpression"]),
    params: Schema.Array(Schema.Unknown),
    body: Schema.Unknown,
    ...Placed,
  }),
)

export const isViewOf = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("MemberExpression"),
      object: Schema.Struct({ name: Schema.Literal("View") }),
      property: Schema.Struct({ name: Schema.Literal("of") }),
    }),
    arguments: Schema.NonEmptyArray(Span),
    ...Placed,
  }),
)

export const isPropsView = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("CallExpression"),
      callee: Schema.Struct({
        type: Schema.Literal("MemberExpression"),
        object: Schema.Struct({ name: Schema.Literal("Props") }),
        property: Schema.Struct({ name: Schema.Literal("view") }),
      }),
      arguments: Schema.Array(Schema.Unknown),
    }),
    arguments: Schema.NonEmptyArray(Span),
    ...Placed,
  }),
)

export const isViewLive = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("MemberExpression"),
      object: Schema.Struct({ name: Schema.Literal("View") }),
      property: Schema.Struct({ name: Schema.Literal("live") }),
    }),
    arguments: Schema.Tuple([Span]),
    ...Placed,
  }),
)

export const isMember = Schema.is(
  Schema.Struct({
    type: Schema.Literal("MemberExpression"),
    object: Schema.Unknown,
    property: Schema.Unknown,
    computed: Schema.Boolean,
    ...Placed,
  }),
)

export const isProperty = Schema.is(
  Schema.Struct({
    type: Schema.Literal("Property"),
    key: Schema.Unknown,
    value: Schema.Unknown,
    computed: Schema.Boolean,
    shorthand: Schema.Boolean,
    ...Placed,
  }),
)

export const isPattern = Schema.is(
  Schema.Struct({
    type: Schema.Literal("ObjectPattern"),
    properties: Schema.Array(Schema.Unknown),
    ...Placed,
  }),
)

export const isObject = Schema.is(
  Schema.Struct({
    type: Schema.Literal("ObjectExpression"),
    properties: Schema.Array(Schema.Unknown),
    ...Placed,
  }),
)

export const isArray = Schema.is(
  Schema.Struct({
    type: Schema.Literal("ArrayExpression"),
    elements: Schema.Array(Schema.Unknown),
    ...Placed,
  }),
)

export const isContainer = Schema.is(
  Schema.Struct({ type: Schema.Literal("JSXExpressionContainer"), expression: Span }),
)

export const isAttribute = Schema.is(
  Schema.Struct({
    type: Schema.Literal("JSXAttribute"),
    name: Schema.Struct({ ...Placed }),
    value: Schema.Unknown,
  }),
)

export const isSpread = Schema.is(
  Schema.Struct({ type: Schema.Literal("JSXSpreadAttribute"), argument: Span }),
)

export const isElement = Schema.is(
  Schema.Struct({
    type: Schema.Literal("JSXElement"),
    openingElement: Schema.Struct({
      name: Schema.Struct({ ...Placed }),
      attributes: Schema.Array(Schema.Unknown),
    }),
    children: Schema.Array(Schema.Unknown),
    ...Placed,
  }),
)

export const ElementOf = Schema.Struct({
  type: Schema.Literal("JSXElement"),
  openingElement: Schema.Struct({
    name: Schema.Struct({ ...Placed }),
    attributes: Schema.Array(Schema.Unknown),
  }),
  children: Schema.Array(Schema.Unknown),
  ...Placed,
})

export const isFragment = Schema.is(
  Schema.Struct({ type: Schema.Literal("JSXFragment"), children: Schema.Array(Schema.Unknown) }),
)

export const isBlock = Schema.is(
  Schema.Struct({ type: Schema.Literal("BlockStatement"), body: Schema.Array(Schema.Unknown) }),
)

export const isReturn = Schema.is(
  Schema.Struct({ type: Schema.Literal("ReturnStatement"), argument: Schema.Unknown }),
)

export const isMutatingCall = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("MemberExpression"),
      property: Schema.Struct({
        name: Schema.Literals([
          "push",
          "pop",
          "shift",
          "unshift",
          "splice",
          "sort",
          "reverse",
          "fill",
          "copyWithin",
        ]),
      }),
    }),
  }),
)

export const isConditional = Schema.is(
  Schema.Struct({
    type: Schema.Literal("ConditionalExpression"),
    test: Span,
    consequent: Span,
    alternate: Span,
  }),
)

export const isLogical = Schema.is(
  Schema.Struct({
    type: Schema.Literal("LogicalExpression"),
    operator: Schema.String,
    left: Span,
    right: Span,
  }),
)

export const isNot = Schema.is(
  Schema.Struct({
    type: Schema.Literal("UnaryExpression"),
    operator: Schema.Literal("!"),
    argument: Schema.Unknown,
  }),
)

export const isTemplate = Schema.is(
  Schema.Struct({
    type: Schema.Literal("TemplateLiteral"),
    expressions: Schema.Array(Schema.Unknown),
  }),
)

export const isChange = ofType("AssignmentExpression", "UpdateExpression", "AwaitExpression")

export const isTyped = ofType("TSAsExpression", "TSNonNullExpression", "TSSatisfiesExpression")

export const isAnyType = (node: unknown): boolean =>
  isNode(node) && node.type.startsWith("TS") && !isTyped(node)

export const isDeclarator = Schema.is(
  Schema.Struct({ type: Schema.Literal("VariableDeclarator"), id: Schema.Unknown }),
)

export const Member = Schema.Struct({
  type: Schema.Literal("MemberExpression"),
  object: Schema.Unknown,
  property: Schema.Unknown,
  computed: Schema.Boolean,
  ...Placed,
})

export const Property = Schema.Struct({
  type: Schema.Literal("Property"),
  key: Schema.Unknown,
  value: Schema.Unknown,
  computed: Schema.Boolean,
  shorthand: Schema.Boolean,
  ...Placed,
})

export const isStateCall = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      object: Schema.Struct({ name: Schema.Literals(["UiState", "Reactive"]) }),
    }),
    arguments: Schema.Array(Schema.Unknown),
  }),
)

export const isBinary = Schema.is(
  Schema.Struct({
    type: Schema.Literal("BinaryExpression"),
    left: Schema.Unknown,
    right: Schema.Unknown,
  }),
)

export const isUnary = Schema.is(
  Schema.Struct({ type: Schema.Literal("UnaryExpression"), argument: Schema.Unknown }),
)

export const operandsOf = (given: unknown): ReadonlyArray<unknown> => {
  const node = unwrapped(given)

  return isLogical(node) ? [...operandsOf(node.left), ...operandsOf(node.right)] : [node]
}

export const testsOf = (node: unknown): ReadonlyArray<unknown> => {
  if (isConditional(node)) return operandsOf(node.test)
  if (isLogical(node)) return operandsOf(node.left)
  if (isNot(node)) return operandsOf(node.argument)

  return isTemplate(node) ? node.expressions : []
}

export type Spanned = { readonly start: number; readonly end: number }

export const isLiteral = Schema.is(
  Schema.Struct({ type: Schema.Literal("Literal"), value: Schema.Unknown }),
)

export const isSpan = Schema.is(Span)

export const isChain = Schema.is(
  Schema.Struct({ type: Schema.Literal("ChainExpression"), expression: Schema.Unknown }),
)

export const isMapped = Schema.is(
  Schema.Struct({
    type: Schema.Literal("CallExpression"),
    callee: Schema.Struct({
      type: Schema.Literal("MemberExpression"),
      object: Span,
      property: Schema.Struct({ name: Schema.Literal("map") }),
      computed: Schema.Literal(false),
    }),
    arguments: Schema.Tuple([Schema.Unknown]),
    ...Placed,
  }),
)

export const FunctionOf = Schema.Struct({
  type: Schema.Literals(["ArrowFunctionExpression", "FunctionExpression"]),
  params: Schema.Array(Schema.Unknown),
  body: Schema.Unknown,
  ...Placed,
})

export const isJsx = ofType("JSXElement", "JSXFragment")

export const isParenthesized = Schema.is(
  Schema.Struct({ type: Schema.Literal("ParenthesizedExpression"), expression: Schema.Unknown }),
)

export const unwrapped = (node: unknown): unknown =>
  isParenthesized(node) ? unwrapped(node.expression) : node

export type Seen = {
  readonly params: ReadonlyArray<unknown>
  readonly body: unknown
  readonly fields: ReadonlyArray<unknown>
}

const isConstant = Schema.is(
  Schema.Struct({
    type: Schema.Literal("VariableDeclarator"),
    id: Schema.Struct({ type: Schema.Literal("Identifier"), name: Schema.String }),
    init: Schema.Unknown,
  }),
)

const isFunctionDeclared = Schema.is(
  Schema.Struct({
    type: Schema.Literal("FunctionDeclaration"),
    id: Schema.Struct({ name: Schema.String }),
    params: Schema.Array(Schema.Unknown),
    body: Schema.Unknown,
  }),
)

const isChoice = (node: unknown): boolean => {
  if (isConditional(node)) return isDrawn(node.consequent) || isDrawn(node.alternate)

  return isLogical(node) && node.operator === "&&" && isDrawn(node.right)
}

export const isDrawn = (given: unknown): boolean => {
  const node = unwrapped(given)

  return isJsx(node) || isChoice(node)
}

const draws = (body: unknown): boolean => {
  if (!isBlock(body)) return isDrawn(body)

  return body.body.some((statement) => isReturn(statement) && isDrawn(statement.argument))
}

export type Bare = {
  readonly name: string
  readonly params: ReadonlyArray<unknown>
  readonly body: unknown
}

const namedFunction = (node: object): Option.Option<Bare> => {
  if (isFunctionDeclared(node))
    return Option.some({ name: node.id.name, params: node.params, body: node.body })
  if (!isConstant(node) || !isFunction(node.init)) return Option.none()

  return Option.some({ name: node.id.name, params: node.init.params, body: node.init.body })
}

export const bareView = (node: object): Option.Option<Bare> =>
  Option.filter(namedFunction(node), ({ name, body }) => isCapital(name) && draws(body))

export const takesProps = (node: object): boolean =>
  Option.exists(bareView(node), ({ params }) => params.length > 0)

export const viewOf = (node: object): Option.Option<Seen> => {
  const bare = bareView(node)
  if (Option.isSome(bare))
    return Option.some({ params: bare.value.params, body: bare.value.body, fields: [] })

  if (!isViewOf(node) && !isPropsView(node)) return Option.none()

  const [draw] = node.arguments
  const fields = isPropsView(node) ? node.callee.arguments : []

  return isFunction(draw)
    ? Option.some({ params: draw.params, body: draw.body, fields })
    : Option.none()
}
