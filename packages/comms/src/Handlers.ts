import { Effect } from "effect"
import { CommsActions } from "./Actions.ts"
import { Comms } from "./Comms.ts"

export const handlers = CommsActions.toLayer(
  Effect.gen(function* () {
    const comms = yield* Comms

    return CommsActions.of({
      ListRooms: () => comms.rooms,
      ListPosts: ({ room }) => comms.posts(room),
      WatchPosts: ({ room }) => comms.postsLive(room),
      SendPost: ({ room, text }) => comms.send(room, text)
    })
  })
)
