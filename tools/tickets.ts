export type TicketFile = { readonly name: string; readonly text: string }

const ticketName = /^sto-[a-z0-9]{4}\.md$/

const idLine = /^id: (.*)$/m

const idOf = (text: string): string | undefined => idLine.exec(text)?.[1]

const problemOf = ({ name, text }: TicketFile): ReadonlyArray<string> => {
  if (!ticketName.test(name)) return [`${name} is not named sto-<id>.md; rename a ticket made in a worktree to sto-`]
  const id = idOf(text)
  const expected = name.replace(/\.md$/, "")

  return id === expected ? [] : [`${name} has id ${id ?? "(none)"}, not ${expected}`]
}

export const ticketProblems = (files: ReadonlyArray<TicketFile>): ReadonlyArray<string> => files.flatMap(problemOf)
