import { type Cause, Context, Effect, Schema, type Stream } from "effect"
import { Tool, Toolkit } from "effect/ai"
import { ClusterSchema } from "effect/cluster"
import { Headers } from "effect/http"
import { Rpc, RpcGroup, RpcMessage } from "effect/rpc"

export type Kind = "query" | "command" | "stream"

export const Kind = Context.Reference<Kind>("@storm/framework/Action/Kind", { defaultValue: () => "query" })

export const Description = Context.Reference<string>("@storm/framework/Action/Description", {
  defaultValue: () => ""
})

export type Contract<Payload extends Schema.Top, Success extends Schema.Top, Error extends Schema.Top> = {
  readonly description: string
  readonly payload: Payload
  readonly success: Success
  readonly error: Error
}

const unary =
  (kind: "query" | "command") =>
  <const Tag extends string, Payload extends Schema.Top, Success extends Schema.Top, Error extends Schema.Top>(
    tag: Tag,
    contract: Contract<Payload, Success, Error>
  ) =>
    Rpc.make(tag, { payload: contract.payload, success: contract.success, error: contract.error })
      .annotate(Kind, kind)
      .annotate(Description, contract.description)

export const query = unary("query")

export const command = unary("command")

export const stream = <
  const Tag extends string,
  Payload extends Schema.Top,
  Success extends Schema.Top,
  Error extends Schema.Top
>(
  tag: Tag,
  contract: Contract<Payload, Success, Error>
) =>
  Rpc.make(tag, { payload: contract.payload, success: contract.success, error: contract.error, stream: true })
    .annotate(Kind, "stream")
    .annotate(Description, contract.description)

export const mailbox = <const Tag extends string, Payload extends Schema.Top>(
  tag: Tag,
  contract: { readonly description: string; readonly payload: Payload }
) =>
  Rpc.make(tag, { payload: contract.payload })
    .annotate(Kind, "command")
    .annotate(Description, contract.description)
    .annotate(ClusterSchema.Persisted, true)

export const keyedMailbox = <const Tag extends string, const Fields extends Schema.Struct.Fields>(
  tag: Tag,
  contract: {
    readonly description: string
    readonly payload: Fields
    readonly key: NonNullable<NonNullable<Parameters<typeof Rpc.make<Tag, Fields>>[1]>["primaryKey"]>
  }
) =>
  Rpc.make(tag, { payload: contract.payload, primaryKey: contract.key })
    .annotate(Kind, "command")
    .annotate(Description, contract.description)
    .annotate(ClusterSchema.Persisted, true)

export const group = RpcGroup.make

export type Described = {
  readonly tag: string
  readonly kind: Kind
  readonly description: string
}

export const describe = (action: Rpc.Any): Described => ({
  tag: action._tag,
  kind: Context.get(action.annotations, Kind),
  description: Context.get(action.annotations, Description)
})

export const catalogue = <Rpcs extends Rpc.Any>(actions: RpcGroup.RpcGroup<Rpcs>): ReadonlyArray<Described> =>
  Array.from(actions.requests.values(), describe)

export class ActionRefused extends Schema.TaggedError<ActionRefused, { readonly brand: unique symbol }>()(
  "ActionRefused",
  { action: Schema.String, error: Schema.Json }
) {}

type ToolReady = Rpc.AnyWithProps & {
  readonly payloadSchema: Schema.Codec<unknown, unknown>
  readonly successSchema: Schema.Codec<unknown, unknown>
  readonly errorSchema: Schema.Codec<unknown, unknown>
}

const toolName = (tag: string) => tag.replaceAll(/(?<=[a-z0-9])(?=[A-Z])/g, "_").toLowerCase()

const isUnary = (action: Rpc.Any) => Context.get(action.annotations, Kind) !== "stream"

const unaryActions = <Rpcs extends ToolReady>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  Array.from(actions.requests.values()).filter(isUnary)

const toTool = (action: ToolReady) =>
  Tool.make(toolName(action._tag), {
    description: Context.get(action.annotations, Description),
    parameters: action.payloadSchema,
    success: action.successSchema,
    failure: ActionRefused,
    failureMode: "return"
  })

export const tools = <Rpcs extends ToolReady>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  Toolkit.make(...unaryActions(actions).map(toTool))

type ActionHandler = {
  readonly handler: (
    request: unknown,
    options: Parameters<Rpc.Handler<string>["handler"]>[1]
  ) => Effect.Effect<unknown, Cause.YieldableError> | Stream.Stream<unknown, Cause.YieldableError>
  readonly context: Context.Context<never>
}

const handlerKey = (action: Rpc.Any) => Context.Service<never, ActionHandler>(action.key)

const notUnary = () => Effect.die(new Error("An agent tool runs only a plain query or command"))

const refusal = (action: ToolReady) => (error: unknown) =>
  Schema.encodeUnknownEffect(Schema.toCodecJson(action.errorSchema))(error).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.Json)),
    Effect.orDie,
    Effect.flatMap((encoded) => new ActionRefused({ action: action._tag, error: encoded }))
  )

const settled = (action: ToolReady, result: ReturnType<ActionHandler["handler"]>) => {
  if (Rpc.isWrapper(result)) return notUnary()

  if (!Effect.isEffect(result)) return notUnary()

  return Effect.catch(result, refusal(action))
}

const runAction = (handlers: Context.Context<never>, action: ToolReady) => (params: unknown) => {
  const { handler, context } = Context.getUnsafe(handlers, handlerKey(action))

  const result = handler(params, {
    client: new Rpc.ServerClient(0),
    requestId: RpcMessage.RequestId(action._tag),
    remoteParentSpan: undefined,
    headers: Headers.empty,
    rpc: action
  })

  return settled(action, result).pipe(Effect.provide(context))
}

export const toolHandlers = <Rpcs extends ToolReady>(actions: RpcGroup.RpcGroup<Rpcs>) =>
  tools(actions).toLayer(
    Effect.gen(function* () {
      const handlers = yield* Effect.context<Rpc.ToHandler<Rpcs>>()

      return Object.fromEntries(
        unaryActions(actions).map((action) => [toolName(action._tag), runAction(handlers, action)])
      )
    })
  )
