import { assert, describe, it } from "@effect/vitest"
import { Schema } from "effect"
import { Filter, Ticket, applyFilter, isBlocked, isReady } from "./Ticket.ts"

const Tickets = Schema.Array(Ticket)

describe("ticket rules", () => {
  it.prop("a done ticket is never blocked, and a ready ticket never is either", { tickets: Tickets }, ({ tickets }) => {
    assert.isTrue(tickets.every((ticket) => !(ticket.status === "done" && isBlocked(ticket, tickets))))
    assert.isTrue(tickets.every((ticket) => !(isReady(ticket, tickets) && isBlocked(ticket, tickets))))
  })

  it.prop("a ticket blocked by nothing open is not blocked", { tickets: Tickets }, ({ tickets }) => {
    const allDone = tickets.map((ticket) => ({ ...ticket, status: "done" as const }))

    assert.isTrue(tickets.every((ticket) => !isBlocked(ticket, allDone)))
  })

  it.prop(
    "every saved view keeps a subset of the board, in board order, and Everything keeps it all",
    { tickets: Tickets, filter: Filter },
    ({ tickets, filter }) => {
      const kept = applyFilter(filter, tickets)

      assert.deepStrictEqual(
        kept,
        tickets.filter((ticket) => kept.includes(ticket))
      )
      assert.deepStrictEqual(applyFilter({ _tag: "Everything" }, tickets), tickets)
    }
  )

  it.prop("Urgent and high keeps exactly the urgent and high tickets", { tickets: Tickets }, ({ tickets }) => {
    assert.deepStrictEqual(
      applyFilter({ _tag: "AtLeast", priority: "high" }, tickets),
      tickets.filter((ticket) => ticket.priority === "urgent" || ticket.priority === "high")
    )
  })
})
