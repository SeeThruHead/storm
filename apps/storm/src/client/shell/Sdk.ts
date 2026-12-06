import { NodeName } from "@storm/kernel/Ids.ts"
import { Context, Effect, Layer, Option, PubSub, Schema, Stream } from "effect"
import type { Scope } from "effect"
import type { Rpc, RpcClient, RpcClientError } from "effect/rpc"
import { Reactive } from "spar"
import type { Element } from "spar"
import type { Actions } from "../../contract.ts"
import type { Command } from "./Commands.ts"
import type { Placement } from "./Layout.ts"
import { Live } from "./Live.ts"
import type { LiveState } from "./Live.ts"
import { StormApi } from "./StormApi.ts"
import { OutboxSender } from "./OutboxSender.ts"
import { Screens } from "@storm/terminal/Screen.ts"
import type { Screen } from "@storm/terminal/Screen.ts"

export type Event = { readonly _tag: string }

export type Publisher<A extends Event, I> = {
  readonly name: string
  readonly publishes: Schema.Codec<A, I>
}

type Published = { readonly publisher: string; readonly payload: unknown }

export class BadEvent extends Schema.TaggedError<BadEvent, { readonly brand: unique symbol }>()("BadEvent", {
  publisher: Schema.String,
  message: Schema.String
}) {}

type Call = <const Tag extends Actions["_tag"]>(
  action: { readonly _tag: Tag },
  payload: Rpc.PayloadConstructor<Rpc.ExtractTag<Actions, Tag>>
) => RpcClient.RpcClient.Result<Rpc.ExtractTag<Actions, Tag>, RpcClientError.RpcClientError, false, false>

type Mount = (placement: Placement) => Effect.Effect<Element, never, Sdk | Scope.Scope>

export class Sdk extends Context.Service<
  Sdk,
  {
    readonly actions: { readonly call: Call }
    readonly commands: { readonly run: <A, I>(command: Command<A, I>, args: A) => Effect.Effect<void> }
    readonly live: { readonly select: <A>(selector: (state: LiveState) => A) => Reactive.Reactive<A> }
    readonly events: {
      readonly publish: <A extends Event, I>(publisher: Publisher<A, I>, event: A) => Effect.Effect<void, BadEvent>
      readonly latest: <A extends Event, I, const Tag extends A["_tag"]>(
        publisher: Publisher<A, I>,
        tag: Tag
      ) => Effect.Effect<Reactive.Reactive<Option.Option<Extract<A, { readonly _tag: Tag }>>>, never, Scope.Scope>
    }
    readonly components: { readonly mount: Mount }
    readonly screens: { readonly open: (host: HTMLElement) => Effect.Effect<Screen, never, Scope.Scope> }
  }
>()("storm/client/Sdk") {}

const StormEvent = Schema.Union([
  Schema.TaggedStruct("SlicePicked", { slice: NodeName }),
  Schema.TaggedStruct("AgentPicked", { agent: Schema.NullOr(NodeName) })
])

export const Storm: Publisher<typeof StormEvent.Type, typeof StormEvent.Encoded> = {
  name: "storm",
  publishes: StormEvent
}

const isTagged =
  <A extends Event, const Tag extends A["_tag"]>(tag: Tag) =>
  (event: A): event is Extract<A, { readonly _tag: Tag }> =>
    event._tag === tag

export const layer = (mount: Mount) =>
  Layer.effect(
    Sdk,
    Effect.gen(function* () {
      const api = yield* StormApi
      const live = yield* Live
      const outbox = yield* OutboxSender
      const bus = yield* PubSub.unbounded<Published>()
      const screens = yield* Screens

      const publish = <A extends Event, I>(publisher: Publisher<A, I>, event: A) =>
        Schema.decodeUnknownEffect(publisher.publishes)(event).pipe(
          Effect.mapError((problem) => new BadEvent({ publisher: publisher.name, message: problem.message })),
          Effect.flatMap((checked) => PubSub.publish(bus, { publisher: publisher.name, payload: checked })),
          Effect.asVoid
        )

      const latest = <A extends Event, I, const Tag extends A["_tag"]>(publisher: Publisher<A, I>, tag: Tag) =>
        Reactive.fromStream(
          Option.none<Extract<A, { readonly _tag: Tag }>>(),
          Stream.fromPubSub(bus).pipe(
            Stream.filter((sent) => sent.publisher === publisher.name),
            Stream.mapEffect((sent) => Effect.option(Schema.decodeUnknownEffect(publisher.publishes)(sent.payload))),
            Stream.flatMap((decoded) => Stream.fromIterable(Option.toArray(decoded))),
            Stream.filter(isTagged<A, Tag>(tag)),
            Stream.map(Option.some)
          )
        )

      yield* live.state.changes.pipe(
        Stream.map((state) => state.viewer),
        Stream.changesWith((before, after) => before.slice === after.slice && before.agent === after.agent),
        Stream.runForEach((viewer) =>
          Effect.all([
            Option.match(Option.fromNullishOr(viewer.slice), {
              onNone: () => Effect.void,
              onSome: (slice) => publish(Storm, { _tag: "SlicePicked", slice })
            }),
            publish(Storm, { _tag: "AgentPicked", agent: viewer.agent })
          ]).pipe(Effect.orDie)
        ),
        Effect.forkScoped
      )

      return Sdk.of({
        actions: { call: (action, payload) => api.call(action._tag, payload) },
        commands: {
          run: (command, args) =>
            command
              .run(args)
              .pipe(
                Effect.provideService(Live, live),
                Effect.provideService(StormApi, api),
                Effect.provideService(OutboxSender, outbox)
              )
        },
        live: { select: (selector) => Reactive.map(live.state, selector) },
        events: { publish, latest },
        components: { mount },
        screens: { open: screens.open }
      })
    })
  )
