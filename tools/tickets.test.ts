import { assert, describe, it } from "@effect/vitest"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import { ticketProblems } from "./tickets.ts"

const ticketsDir = resolve(import.meta.dirname, "..", ".tickets")

const ticket = (id: string) => `---\nid: ${id}\nstatus: open\n---\n# A ticket\n`

describe("ticket files", () => {
  it("are each named sto-<id>.md with a matching id", () => {
    const files = readdirSync(ticketsDir).map((name) => ({
      name,
      text: readFileSync(resolve(ticketsDir, name), "utf8")
    }))

    assert.deepStrictEqual(ticketProblems(files), [])
  })

  it("refuse a prefix tk took from a worktree's folder name", () => {
    assert.deepStrictEqual(ticketProblems([{ name: "sibh-3mo1.md", text: ticket("sibh-3mo1") }]), [
      "sibh-3mo1.md is not named sto-<id>.md; rename a ticket made in a worktree to sto-"
    ])
  })

  it("refuse a file renamed to sto- whose id still has the old prefix", () => {
    assert.deepStrictEqual(ticketProblems([{ name: "sto-3mo1.md", text: ticket("sibh-3mo1") }]), [
      "sto-3mo1.md has id sibh-3mo1, not sto-3mo1"
    ])
  })
})
