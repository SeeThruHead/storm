import { NodeName } from "@storm/kernel/Ids.ts"
import { Option, Schema } from "effect"

export type Said = {
  readonly from: NodeName
  readonly text: string
  readonly again: boolean
  readonly by?: NodeName
}

export const toolServer = "storm"

const toolPrefix = `mcp__${toolServer}__`

const againNote = "This message is being delivered again after an interruption; you may already have acted on it."

const sent = /^Message from ([^:\n ]+)(?: \(typed by ([^)\n]+)\))?:\n\n([\s\S]*)$/

const readName = Schema.decodeUnknownOption(NodeName)

export const toolName = (tool: string): string => (tool.startsWith(toolPrefix) ? tool.slice(toolPrefix.length) : tool)

const typedBy = (said: Said): string => (said.by === undefined ? "" : ` (typed by ${said.by})`)

const byOf = (name: string | undefined): { readonly by?: NodeName } =>
  Option.match(readName(name), { onNone: () => ({}), onSome: (by) => ({ by }) })

export const prompt = (said: Said): string => {
  const message = `Message from ${said.from}${typedBy(said)}:\n\n${said.text}`

  return said.again ? `${againNote}\n\n${message}` : message
}

const withoutNote = (text: string): { readonly again: boolean; readonly rest: string } =>
  text.startsWith(`${againNote}\n\n`)
    ? { again: true, rest: text.slice(againNote.length + 2) }
    : { again: false, rest: text }

export const heard = (text: string): Option.Option<Said> => {
  const { again, rest } = withoutNote(text)
  const match = sent.exec(rest)

  return Option.flatMap(Option.fromNullishOr(match), (found) =>
    Option.map(readName(found[1]), (from) => ({ from, text: found[3] ?? "", again, ...byOf(found[2]) }))
  )
}

export const userText = (said: Said): string =>
  `${said.again ? `${said.from} (again)` : said.from}${typedBy(said)}: ${said.text}`
