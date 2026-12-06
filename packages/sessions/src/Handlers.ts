import { Effect } from "effect"
import { SessionsActions } from "./Actions.ts"
import { Sessions } from "./Sessions.ts"

export const handlers = SessionsActions.toLayer(
  Effect.gen(function* () {
    const sessions = yield* Sessions

    return SessionsActions.of({
      ListAgents: () => sessions.agents,
      WatchStatuses: () => sessions.statuses,
      ListSessions: ({ agent }) => sessions.sessions(agent),
      WatchTranscript: ({ session }) => sessions.transcript(session),
      AnswerQuestion: ({ session, question, answer }) => sessions.answer(session, question, answer),
      StoreSecret: ({ session, request, value }) => sessions.storeSecret(session, request, value)
    })
  })
)
