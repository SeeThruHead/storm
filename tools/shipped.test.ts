import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { Effect, FileSystem } from "effect"
import { Sha } from "./releases.ts"
import { changeBetween } from "./shipped.ts"

const git = (directory: string, ...args: ReadonlyArray<string>) =>
  ChildProcessSpawner.ChildProcessSpawner.use((spawner) =>
    spawner.string(ChildProcess.make("git", ["-C", directory, ...args]))
  ).pipe(Effect.map((output) => output.trim()))

const ticket = (status: string) => `---\nid: sto-abcd\nstatus: ${status}\n---\n# Pages for the Timeline\n`

const committed = Effect.fn("test.committed")(function* (directory: string, message: string) {
  yield* git(directory, "add", "--all")
  yield* git(directory, "commit", "--quiet", "--message", message)

  const sha = yield* git(directory, "rev-parse", "--short", "HEAD")

  return Sha.make(sha)
})

const repo = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const directory = yield* fs.makeTempDirectoryScoped()
  yield* git(directory, "init", "--quiet")
  yield* git(directory, "config", "user.email", "test@storm.invalid")
  yield* git(directory, "config", "user.name", "Storm test")
  yield* fs.makeDirectory(`${directory}/.tickets`)
  yield* fs.writeFileString(`${directory}/.tickets/sto-abcd.md`, ticket("open"))
  const opened = yield* committed(directory, "Open the ticket")
  yield* fs.writeFileString(`${directory}/notes.txt`, "a change\n")
  const changed = yield* committed(directory, "Add the notes")
  yield* fs.writeFileString(`${directory}/.tickets/sto-abcd.md`, ticket("closed"))
  const closed = yield* committed(directory, "Close the ticket")

  return { directory, opened, changed, closed }
})

describe("what a deploy ships, read from git", () => {
  it.effect("going forward lists the new commits and the tickets they close", () =>
    Effect.gen(function* () {
      const { directory, opened, changed, closed } = yield* repo
      const change = yield* changeBetween(directory, opened, closed)

      assert.isTrue(change.ahead)
      assert.deepStrictEqual(change.commits, [
        { sha: closed, subject: "Close the ticket" },
        { sha: changed, subject: "Add the notes" }
      ])
      assert.deepStrictEqual(change.tickets, {
        closed: [{ id: "sto-abcd", title: "Pages for the Timeline" }],
        reopened: []
      })
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.effect("going back lists the commits that leave and the tickets that reopen", () =>
    Effect.gen(function* () {
      const { directory, opened, closed } = yield* repo
      const change = yield* changeBetween(directory, closed, opened)

      assert.isFalse(change.ahead)
      assert.strictEqual(change.commits.length, 2)
      assert.deepStrictEqual(change.tickets, {
        closed: [],
        reopened: [{ id: "sto-abcd", title: "Pages for the Timeline" }]
      })
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
