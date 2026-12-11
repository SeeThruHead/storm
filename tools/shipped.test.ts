import { BunServices } from "@effect/platform-bun"
import { assert, describe, it } from "@effect/vitest"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { Effect, FileSystem, Layer, Predicate } from "effect"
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

type Decoy = {
  readonly repository: string
  readonly gitDir: string
  readonly hookEnv: Readonly<Record<string, string>>
}

const hooked = (decoy: Decoy, command: ChildProcess.Command): ChildProcess.Command =>
  Predicate.isTagged(command, "StandardCommand")
    ? ChildProcess.make(command.command, command.args, {
        ...command.options,
        env: { ...decoy.hookEnv, ...command.options.env },
        extendEnv: true
      })
    : command

const insideAHook = (decoy: Decoy) =>
  Layer.effect(
    ChildProcessSpawner.ChildProcessSpawner,
    Effect.map(ChildProcessSpawner.ChildProcessSpawner, (base) =>
      ChildProcessSpawner.make((command) => base.spawn(hooked(decoy, command)))
    )
  )

const decoyRepo = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const fixture = yield* fixtureGit
  const repository = yield* fs.makeTempDirectoryScoped()
  yield* fixture(repository, "init", "--quiet")
  yield* fs.writeFileString(`${repository}/branch.txt`, "the branch being pushed\n")
  yield* committed(fixture, repository, "The branch being pushed")
  const gitDir = `${repository}/.git`

  const decoy: Decoy = {
    repository,
    gitDir,
    hookEnv: { GIT_DIR: gitDir, GIT_INDEX_FILE: `${gitDir}/index`, GIT_COMMON_DIR: gitDir }
  }

  return decoy
})

const decoyWorktree = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const fixture = yield* fixtureGit
  const repository = yield* fs.makeTempDirectoryScoped()
  const elsewhere = yield* fs.makeTempDirectoryScoped()
  yield* fixture(repository, "init", "--quiet")
  yield* fs.writeFileString(`${repository}/main.txt`, "main\n")
  yield* committed(fixture, repository, "Main")
  yield* fixture(repository, "worktree", "add", "--quiet", "-b", "pushed", `${elsewhere}/pushed`)
  const gitDir = `${repository}/.git/worktrees/pushed`
  const decoy: Decoy = { repository, gitDir, hookEnv: { GIT_DIR: gitDir, GIT_PREFIX: "" } }

  return decoy
})

const stateOf = Effect.fn("test.stateOf")(function* (decoy: Decoy) {
  const fs = yield* FileSystem.FileSystem
  const config = yield* fs.readFileString(`${decoy.repository}/.git/config`)
  const refs = yield* git(decoy.repository, "for-each-ref", "--format=%(refname) %(objectname)")
  const index = yield* fs.readFile(`${decoy.gitDir}/index`)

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

const leftUntouched = Effect.fn("test.leftUntouched")(function* <E, R>(made: Effect.Effect<Decoy, E, R>) {
  const decoy = yield* made
  const before = yield* stateOf(decoy)
  const { directory, opened, closed } = yield* repo.pipe(Effect.provide(insideAHook(decoy)))
  const change = yield* changeBetween(directory, opened, closed).pipe(Effect.provide(insideAHook(decoy)))
  const after = yield* stateOf(decoy)

  assert.deepStrictEqual(after, before)
  assert.strictEqual(change.commits.length, 2)
})

describe("what a deploy ships, read inside a git hook", () => {
  it.effect("a hook's repository variables leave the hook's repository untouched: its refs, index and config", () =>
    leftUntouched(decoyRepo).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )

  it.effect(
    "a hook in a worktree, which sets only GIT_DIR and GIT_PREFIX, leaves the shared config, the refs and the worktree's index untouched",
    () => leftUntouched(decoyWorktree).pipe(Effect.scoped, Effect.provide(BunServices.layer))
  )
})
