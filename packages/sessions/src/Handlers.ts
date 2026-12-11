import { CurrentActor } from "@storm/framework/Identity.ts"
import { Effect } from "effect"
import * as Once from "@storm/framework/Once.ts"
import { AnswerQuestion, SessionsActions, StoreSecret } from "./Actions.ts"
import { Sessions } from "./Sessions.ts"

export const handlers = SessionsActions.toLayer(
  Effect.gen(function* () {
    const sessions = yield* Sessions
    const answeredOnce = Once.keyed(AnswerQuestion)
    const storedOnce = Once.keyed(StoreSecret)

    return SessionsActions.of({
      ListAgents: () => sessions.agents,
      WatchStatuses: () => sessions.statuses,
      ListSessions: ({ agent }) => sessions.sessions(agent),
      WatchTranscript: ({ session }) => sessions.transcript(session),
      WatchTranscriptBatches: ({ session }) => sessions.transcriptBatches(session),
      AnswerQuestion: (request) =>
        answeredOnce(
          request,
          Effect.flatMap(Effect.service(CurrentActor), (by) =>
            sessions.answer(request.session, request.question, request.answer, by)
          )
        ),
      StoreSecret: (secret) =>
        storedOnce(
          secret,
          Effect.flatMap(Effect.service(CurrentActor), (by) =>
            sessions.storeSecret(secret.session, secret.request, secret.value, by)
          )
        )
    })
  })
)
