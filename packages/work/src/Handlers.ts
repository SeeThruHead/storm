import { Effect, Option } from "effect"
import { WorkActions } from "./Actions.ts"
import { Work } from "./Work.ts"

export const handlers = WorkActions.toLayer(
  Effect.gen(function* () {
    const work = yield* Work

    return WorkActions.of({
      ListBoards: () => work.boards,
      ListTickets: ({ board, view }) => work.tickets(board, Option.fromNullishOr(view)),
      WatchBoard: ({ board }) => work.boardLive(board),
      GetTicket: ({ key }) => work.ticket(key),
      MoveTicket: ({ key, status }) => work.move(key, status),
      AddComment: ({ key, text, replyTo }) => work.comment(key, text, Option.fromNullishOr(replyTo)),
      ListSavedViews: () => work.savedViews
    })
  })
)
