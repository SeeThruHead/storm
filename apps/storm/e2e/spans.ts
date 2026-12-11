import type { APIRequestContext } from "@playwright/test"
import { fromText } from "../src/server/Spans.ts"
import type { Recorded } from "../src/server/Spans.ts"
import { backendPath } from "../src/server/Traces.ts"

export const spansText = async (request: APIRequestContext, url: string, token: string): Promise<string> => {
  const response = await request.get(new URL(`${backendPath}/spans`, url).toString(), {
    headers: { Authorization: `Bearer ${token}` }
  })

  return response.text()
}

export const spansOf = async (
  request: APIRequestContext,
  url: string,
  token: string
): Promise<ReadonlyArray<Recorded>> => fromText(await spansText(request, url, token))

export const turnEnded = (spans: ReadonlyArray<Recorded>, node: string): boolean =>
  spans.some(
    (span) => span.name === "AgentKind.turn" && span.attributes["storm.node"] === node && span.endedAt !== null
  )
