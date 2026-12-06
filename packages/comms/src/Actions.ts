import * as Action from "@storm/framework/Action.ts"
import { RoomId } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Post, Room, RoomNotFound } from "./Room.ts"

export const ListRooms = Action.query("ListRooms", {
  description: "Every room: its slice, its members, and the outside chat it is bridged to, if any.",
  payload: Schema.Void,
  success: Schema.Array(Room),
  error: Schema.Never
})

export const ListPosts = Action.query("ListPosts", {
  description: "A room's posts, oldest first, with who each post woke, held or queued.",
  payload: Schema.Struct({ room: RoomId }),
  success: Schema.Array(Post),
  error: RoomNotFound
})

export const WatchPosts = Action.stream("WatchPosts", {
  description: "A room's posts so far, oldest first, then each new post as it arrives.",
  payload: Schema.Struct({ room: RoomId }),
  success: Post,
  error: RoomNotFound
})

export const SendPost = Action.command("SendPost", {
  description: "Post to a room as the viewer; members named in the text are woken.",
  payload: Schema.Struct({ room: RoomId, text: Schema.NonEmptyString }),
  success: Post,
  error: RoomNotFound
})

export const CommsActions = Action.group(ListRooms, ListPosts, WatchPosts, SendPost)
