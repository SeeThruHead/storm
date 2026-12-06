import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { Effect, FileSystem, Layer } from "effect"
import { Sha } from "./releases.ts"
import { changeBetween, git, gitWith } from "./shipped.ts"

const identity = ["-c", "user.name=Storm test", "-c", "user.email=test@storm.invalid"]

const fixtureGit = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const home = yield* fs.makeTempDirectoryScoped()

  return gitWith({ HOME: home, GIT_CONFIG_NOSYSTEM: "1" }, identity)
})

type FixtureGit = Effect.Success<typeof fixtureGit>

const ticket = (status: string) => `---\nid: sto-abcd\nstatus: ${status}\n---\n# Pages for the Timeline\n`

const committed = Effect.fn("test.committed")(function* (fixture: FixtureGit, directory: string, message: string) {
  yield* fixture(directory, "add", "--all")
  yield* fixture(directory, "commit", "--quiet", "--message", message)

  const sha = yield* fixture(directory, "rev-parse", "--short", "HEAD")

  return Sha.make(sha)
})

const repo = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const fixture = yield* fixtureGit
  const directory = yield* fs.makeTempDirectoryScoped()
  yield* fixture(directory, "init", "--quiet")
  yield* fs.makeDirectory(`${directory}/.tickets`)
  yield* fs.writeFileString(`${directory}/.tickets/sto-abcd.md`, ticket("open"))
  const opened = yield* committed(fixture, directory, "Open the ticket")
  yield* fs.writeFileString(`${directory}/notes.txt`, "a change\n")
  const changed = yield* committed(fixture, directory, "Add the notes")
  yield* fs.writeFileString(`${directory}/.tickets/sto-abcd.md`, ticket("closed"))
  const closed = yield* committed(fixture, directory, "Close the ticket")

  return { directory, opened, changed, closed }
})

const hooked = (decoy: string, command: ChildProcess.Command): ChildProcess.Command =>
  command._tag === "StandardCommand"
    ? ChildProcess.make(command.command, command.args, {
        ...command.options,
        env: {
          GIT_DIR: `${decoy}/.git`,
          GIT_INDEX_FILE: `${decoy}/.git/index`,
          GIT_COMMON_DIR: `${decoy}/.git`,
          ...command.options.env
        },
        extendEnv: true
      })
    : command

const insideAHook = (decoy: string) =>
  Layer.effect(
    ChildProcessSpawner.ChildProcessSpawner,
    Effect.map(ChildProcessSpawner.ChildProcessSpawner, (base) =>
      ChildProcessSpawner.make((command) => base.spawn(hooked(decoy, command)))
    )
  )

const decoyRepo = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const fixture = yield* fixtureGit
  const decoy = yield* fs.makeTempDirectoryScoped()
  yield* fixture(decoy, "init", "--quiet")
  yield* fs.writeFileString(`${decoy}/branch.txt`, "the branch being pushed\n")
  yield* committed(fixture, decoy, "The branch being pushed")

  return decoy
})

const stateOf = Effect.fn("test.stateOf")(function* (decoy: string) {
  const fs = yield* FileSystem.FileSystem
  const config = yield* fs.readFileString(`${decoy}/.git/config`)
  const refs = yield* git(decoy, "for-each-ref", "--format=%(refname) %(objectname)")
  const index = yield* fs.readFile(`${decoy}/.git/index`)

  return { config, refs, index: Buffer.from(index).toString("base64") }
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

describe("what a deploy ships, read inside a git hook", () => {
  it.effect("a hook's repository variables leave the hook's repository untouched: its refs, index and config", () =>
    Effect.gen(function* () {
      const decoy = yield* decoyRepo
      const before = yield* stateOf(decoy)
      const { directory, opened, closed } = yield* repo.pipe(Effect.provide(insideAHook(decoy)))
      const change = yield* changeBetween(directory, opened, closed).pipe(Effect.provide(insideAHook(decoy)))
      const after = yield* stateOf(decoy)

      assert.deepStrictEqual(after, before)
      assert.strictEqual(change.commits.length, 2)
    }).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
