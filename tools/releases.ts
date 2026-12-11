import { Array, Equivalence, Option, Schema } from "effect"

export const Sha = Schema.String.check(Schema.isPattern(/^[0-9a-f]{7,40}$/)).pipe(Schema.brand("Sha"))

export type Sha = typeof Sha.Type

export const History = Schema.Array(Sha)

export type History = typeof History.Type

export const kept = 5

export const deployed = (history: History, sha: Sha): History => [...history.filter((past) => past !== sha), sha]

export const rolledBack = (history: History, from: Sha): History => history.filter((past) => past !== from)

export const previous = (history: History, current: Sha): Option.Option<Sha> =>
  Option.flatMap(
    Array.findFirstIndex(history, (past) => past === current),
    (at) => Array.get(history, at - 1)
  )

export const prunable = (
  history: History,
  present: ReadonlyArray<string>,
  current: Option.Option<Sha>,
  running: ReadonlyArray<Sha>
): ReadonlyArray<string> => {
  const keep = new Set<string>([...history.slice(-kept), ...Option.toArray(current), ...running])

  return present.filter((name) => !keep.has(name))
}

export const instanceOf = (holder: string, unit: string): Option.Option<string> =>
  unit.startsWith(`${holder}@`) && unit.endsWith(".service")
    ? Option.some(unit.slice(holder.length + 1, -".service".length))
    : Option.none()

export const strayHolders = (enabled: ReadonlyArray<string>, holder: string, keep: Sha): ReadonlyArray<string> =>
  enabled.flatMap((unit) => Option.toArray(instanceOf(holder, unit))).filter((instance) => instance !== keep)

export type UnitFiles = {
  readonly name: string
  readonly installed: Option.Option<string>
  readonly release: Option.Option<string>
}

const sameText = Option.makeEquivalence(Equivalence.String)

const matches = (unit: UnitFiles): boolean => Option.isSome(unit.release) && sameText(unit.installed, unit.release)

export const drifted = (units: ReadonlyArray<UnitFiles>): ReadonlyArray<string> =>
  units.filter((unit) => !matches(unit)).map((unit) => unit.name)

export type Commit = { readonly sha: string; readonly subject: string }

export const commitsIn = (log: string): ReadonlyArray<Commit> =>
  log
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const [sha = "", ...subject] = line.split("\t")

      return { sha, subject: subject.join("\t") }
    })

export type TicketAt = {
  readonly id: string
  readonly running: Option.Option<string>
  readonly next: Option.Option<string>
}

export type Ticket = { readonly id: string; readonly title: string }

const frontmatterOf = (text: string): string => (text.startsWith("---\n") ? (text.split("\n---", 2)[0] ?? "") : "")

const statusOf = (text: string): Option.Option<string> =>
  Option.fromNullishOr(/^status:\s*(\S+)\s*$/m.exec(frontmatterOf(text))?.[1])

const titleOf = (text: string): Option.Option<string> => Option.fromNullishOr(/^# (.+)$/m.exec(text)?.[1]?.trim())

const isClosed = (text: Option.Option<string>): boolean =>
  Option.exists(Option.flatMap(text, statusOf), (status) => status === "closed")

const ticketOf = (at: TicketAt): Ticket => ({
  id: at.id,
  title: Option.getOrElse(
    Option.flatMap(
      Option.orElse(at.next, () => at.running),
      titleOf
    ),
    () => at.id
  )
})

export type Moved = { readonly closed: ReadonlyArray<Ticket>; readonly reopened: ReadonlyArray<Ticket> }

export const moved = (tickets: ReadonlyArray<TicketAt>): Moved => ({
  closed: tickets.filter((at) => !isClosed(at.running) && isClosed(at.next)).map(ticketOf),
  reopened: tickets.filter((at) => isClosed(at.running) && !isClosed(at.next)).map(ticketOf)
})

export type Change = {
  readonly running: Sha
  readonly next: Sha
  readonly ahead: boolean
  readonly commits: ReadonlyArray<Commit>
  readonly tickets: Moved
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`

const ticketLines = (heading: string, tickets: ReadonlyArray<Ticket>): ReadonlyArray<string> =>
  tickets.length === 0 ? [] : [heading, ...tickets.map((ticket) => `  ${ticket.title} (${ticket.id})`)]

export const summary = (change: Change): ReadonlyArray<string> => [
  change.ahead
    ? `${plural(change.commits.length, "commit")} since ${change.running}:`
    : `going back from ${change.running}; ${plural(change.commits.length, "commit")} leave:`,
  ...change.commits.map((commit) => `  ${commit.sha} ${commit.subject}`),
  ...ticketLines("closes:", change.tickets.closed),
  ...ticketLines("reopens:", change.tickets.reopened)
]
