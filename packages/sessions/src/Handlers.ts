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
      AttachTerminal: ({ session, size }) => sessions.attach(session, size),
      SendInput: ({ session, bytes }) => sessions.input(session, bytes),
      ResizeTerminal: ({ session, size }) => sessions.resize(session, size)
    })
  })
)
