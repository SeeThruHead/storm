import type { RoomId } from "@storm/kernel/Ids.ts"
import { Context } from "effect"
import type { Effect, Stream } from "effect"
import type { Post, Room, RoomNotFound } from "./Room.ts"

export class Comms extends Context.Service<
  Comms,
  {
    readonly rooms: Effect.Effect<ReadonlyArray<Room>>
    readonly posts: (room: RoomId) => Effect.Effect<ReadonlyArray<Post>, RoomNotFound>
    readonly postsLive: (room: RoomId) => Stream.Stream<Post, RoomNotFound>
    readonly send: (room: RoomId, text: string) => Effect.Effect<Post, RoomNotFound>
  }
>()("@storm/comms/Comms") {}
