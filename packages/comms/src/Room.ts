import { Actor } from "@storm/kernel/Actor.ts"
import { NodeName, PostId, RoomId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"

export const Bridge = Schema.Struct({
  channel: Schema.NonEmptyString,
  state: Schema.Literals(["connected", "reconnecting"]),
  note: Schema.String
})

export type Bridge = typeof Bridge.Type

export const Room = Schema.Struct({
  id: RoomId,
  slice: NodeName,
  name: Schema.NonEmptyString,
  members: Schema.Array(NodeName),
  bridge: Schema.optionalKey(Bridge),
  unreadFrom: Schema.optionalKey(PostId)
})

export type Room = typeof Room.Type

export const Hold = Schema.Struct({ node: NodeName, reason: Schema.NonEmptyString })

export type Hold = typeof Hold.Type

export const Reaction = Schema.Struct({
  emoji: Schema.NonEmptyString,
  count: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1))
})

export type Reaction = typeof Reaction.Type

export const Post = Schema.Struct({
  id: PostId,
  room: RoomId,
  author: Actor,
  at: Schema.DateTimeUtc,
  text: Schema.NonEmptyString,
  woke: Schema.Array(NodeName),
  held: Schema.Array(Hold),
  queued: Schema.Array(Hold),
  reactions: Schema.Array(Reaction),
  edited: Schema.Boolean
})

export type Post = typeof Post.Type

export class RoomNotFound extends Schema.TaggedError<RoomNotFound, { readonly brand: unique symbol }>()(
  "RoomNotFound",
  { room: RoomId, message: Schema.String }
) {}

const words = (text: string): ReadonlySet<string> => new Set(text.toLowerCase().split(/[^a-z0-9-]+/))

export const woken = (text: string, members: ReadonlyArray<NodeName>): ReadonlyArray<NodeName> =>
  members.filter((member) => words(text).has(member))
