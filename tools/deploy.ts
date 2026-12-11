import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Argument, Command, Flag } from "effect/cli"
import { FetchHttpClient, HttpClient } from "effect/http"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { Config, Console, Duration, Effect, FileSystem, Option, Schedule, Schema } from "effect"
import { History, Sha, deployed, drifted, previous, prunable, rolledBack, strayHolders, summary } from "./releases.ts"
import { changeBetween } from "./shipped.ts"

class DeployFailed extends Schema.TaggedError<DeployFailed, { readonly brand: unique symbol }>()("DeployFailed", {
  step: Schema.String,
  why: Schema.String
}) {}

const failed = (step: string) => (cause: { readonly message: string }) => new DeployFailed({ step, why: cause.message })

type Choices = {
  readonly root: Option.Option<string>
  readonly source: Option.Option<string>
  readonly service: string
  readonly holder: string
  readonly port: number
}

const placesFor = Effect.fn("deploy.places")(function* (choices: Choices) {
  const home = yield* Config.String("HOME")
  const root = Option.getOrElse(choices.root, () => `${home}/deploy`)

  return {
    root,
    releases: `${root}/releases`,
    current: `${root}/current`,
    history: `${root}/releases.json`,
    source: Option.getOrElse(choices.source, () => `${root}/storm`),
    service: choices.service,
    holder: choices.holder,
    port: choices.port,
    live: `http://127.0.0.1:${choices.port}/`,
    units: `${home}/.config/systemd/user`
  }
})

type Places = Effect.Success<ReturnType<typeof placesFor>>

const done = ".storm-release"

const answersWithin = Duration.seconds(60)

const shown = <A, R>(step: string, effect: Effect.Effect<A, DeployFailed, R>) =>
  Console.log(`deploy: ${step}`).pipe(Effect.andThen(effect))

const checked = Effect.fn("deploy.checked")(function* (
  step: string,
  command: string,
  args: ReadonlyArray<string>,
  options: ChildProcess.CommandOptions = {}
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

  const code = yield* spawner
    .exitCode(ChildProcess.make(command, [...args], { stdout: "inherit", stderr: "inherit", ...options }))
    .pipe(Effect.mapError(failed(step)))

  if (code !== 0) return yield* new DeployFailed({ step, why: `${command} exited with ${code}` })
})

const read = Effect.fn("deploy.read")(function* (step: string, command: string, args: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const output = yield* spawner.string(ChildProcess.make(command, [...args])).pipe(Effect.mapError(failed(step)))

  return output.trim()
})

const user = (step: string, ...args: ReadonlyArray<string>) => checked(step, "systemctl", ["--user", ...args])

const decodeSha = Schema.decodeUnknownEffect(Sha)

const decodeHistory = Schema.decodeUnknownEffect(Schema.fromJsonString(History))

const encodeHistory = Schema.encodeEffect(Schema.fromJsonString(History))

const historyIn = Effect.fn("deploy.history")(function* (places: Places) {
  const fs = yield* FileSystem.FileSystem
  const exists = yield* fs.exists(places.history).pipe(Effect.mapError(failed("read the release history")))

  if (!exists) return []
  const text = yield* fs.readFileString(places.history).pipe(Effect.mapError(failed("read the release history")))

  return yield* decodeHistory(text).pipe(Effect.mapError(failed("read the release history")))
})

const historyKept = Effect.fn("deploy.historyKept")(function* (places: Places, history: History) {
  const fs = yield* FileSystem.FileSystem
  const text = yield* encodeHistory(history).pipe(Effect.mapError(failed("save the release history")))
  yield* fs.writeFileString(`${places.history}.new`, text).pipe(Effect.mapError(failed("save the release history")))
  yield* fs.rename(`${places.history}.new`, places.history).pipe(Effect.mapError(failed("save the release history")))
})

const currentIn = Effect.fn("deploy.current")(function* (places: Places) {
  const fs = yield* FileSystem.FileSystem
  const target = yield* fs.readLink(places.current).pipe(Effect.option)

  return yield* Option.match(target, {
    onNone: () => Effect.succeed(Option.none<Sha>()),
    onSome: (path) => decodeSha(path.split("/").at(-1)).pipe(Effect.option)
  })
})

const pointed = Effect.fn("deploy.pointed")(function* (places: Places, sha: Sha) {
  const fs = yield* FileSystem.FileSystem
  const next = `${places.current}.new`
  yield* fs.remove(next, { force: true }).pipe(Effect.mapError(failed("point current at the release")))
  yield* fs.symlink(`${places.releases}/${sha}`, next).pipe(Effect.mapError(failed("point current at the release")))
  yield* fs.rename(next, places.current).pipe(Effect.mapError(failed("point current at the release")))
})

const answering = (url: string) =>
  HttpClient.get(url).pipe(
    Effect.mapError(failed(`reach ${url}`)),
    Effect.filterOrFail(
      (answer) => answer.status < 500,
      (answer) => new DeployFailed({ step: `reach ${url}`, why: `it answered ${answer.status}` })
    ),
    Effect.provide(FetchHttpClient.layer),
    Effect.retry(Schedule.spaced(Duration.millis(500))),
    Effect.timeoutOrElse({
      duration: answersWithin,
      orElse: () =>
        Effect.fail(
          new DeployFailed({ step: `reach ${url}`, why: `no answer within ${Duration.format(answersWithin)}` })
        )
    }),
    Effect.asVoid
  )

const decodePort = Schema.decodeUnknownEffect(Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThan(0)))

const portIn = (data: string) =>
  FileSystem.FileSystem.use((fs) => fs.readFileString(`${data}/port`)).pipe(
    Effect.flatMap((text) => decodePort(text.trim())),
    Effect.retry(Schedule.spaced(Duration.millis(200))),
    Effect.timeoutOrElse({
      duration: answersWithin,
      orElse: () =>
        Effect.fail(
          new DeployFailed({
            step: "read the smoke-start's port",
            why: `it wrote no port file within ${Duration.format(answersWithin)}; a commit from before the port file (4171b9d) cannot be smoke-started, so deploy a newer one`
          })
        )
    })
  )

const resolved = Effect.fn("deploy.resolved")(function* (places: Places, commit: string) {
  yield* checked("fetch the source", "git", ["-C", places.source, "fetch", "--quiet", "origin"])
  const sha = yield* read("find the commit", "git", ["-C", places.source, "rev-parse", "--short", `${commit}^{commit}`])

  return yield* decodeSha(sha).pipe(Effect.mapError(failed("find the commit")))
})

const unitFiles = Effect.fn("deploy.unitFiles")(function* (places: Places, sha: Sha, name: string) {
  const fs = yield* FileSystem.FileSystem
  const installed = yield* fs.readFileString(`${places.units}/${name}`).pipe(Effect.option)

  const release = yield* read(`read ${name} from ${sha}`, "git", [
    "-C",
    places.source,
    "show",
    `${sha}:apps/storm/deploy/${name}`
  ]).pipe(Effect.option)

  return { name, installed: Option.map(installed, (text) => text.trim()), release }
})

const unitsChecked = Effect.fn("deploy.unitsChecked")(function* (places: Places, sha: Sha) {
  const units = yield* Effect.forEach([`${places.service}.service`, `${places.holder}@.service`], (name) =>
    unitFiles(places, sha, name)
  )

  const stale = drifted(units)

  if (stale.length === 0) return

  return yield* new DeployFailed({
    step: "check the unit files",
    why: `the unit files in ${places.units} do not match ${sha}'s (${stale.join(", ")}). Copy them from apps/storm/deploy in that commit, run systemctl --user daemon-reload, and deploy again`
  })
})

const enabledHolders = Effect.fn("deploy.enabledHolders")(function* (places: Places, sha: Sha) {
  const fs = yield* FileSystem.FileSystem
  const wanted = yield* fs.readDirectory(`${places.units}/default.target.wants`).pipe(Effect.orElseSucceed(() => []))

  return strayHolders(wanted, places.holder, sha)
})

const built = Effect.fn("deploy.built")(function* (places: Places, sha: Sha) {
  const fs = yield* FileSystem.FileSystem
  const release = `${places.releases}/${sha}`
  const ready = yield* fs.exists(`${release}/${done}`).pipe(Effect.mapError(failed("look for the release")))

  if (ready) return yield* Console.log(`deploy: ${sha} is already built in ${release}`)
  yield* fs
    .remove(release, { recursive: true, force: true })
    .pipe(Effect.mapError(failed("clear a half-built release")))
  yield* fs
    .makeDirectory(places.releases, { recursive: true })
    .pipe(Effect.mapError(failed("make the releases folder")))
  yield* shown(
    "export the commit",
    checked("export the commit", "git", ["clone", "--quiet", "--no-checkout", places.source, release])
  )
  yield* checked("check out the commit", "git", ["-C", release, "checkout", "--quiet", "--detach", sha])
  yield* shown(
    "install dependencies",
    checked("install dependencies", "bun", ["install", "--frozen-lockfile"], { cwd: release })
  )
  yield* shown(
    "build the client",
    checked("build the client", "bun", ["run", "build"], { cwd: `${release}/apps/storm` })
  )
  yield* fs.writeFileString(`${release}/${done}`, sha).pipe(Effect.mapError(failed("mark the release built")))
})

const smoked = Effect.fn("deploy.smoked")(function* (places: Places, sha: Sha) {
  const fs = yield* FileSystem.FileSystem
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

  const data = yield* fs
    .makeTempDirectoryScoped({ prefix: "storm-smoke-" })
    .pipe(Effect.mapError(failed("make a data folder")))

  yield* Console.log(`deploy: smoke-start ${sha}`)
  yield* spawner
    .spawn(
      ChildProcess.make("bun", ["src/main.ts"], {
        cwd: `${places.releases}/${sha}/apps/storm`,
        stdout: "ignore",
        stderr: "inherit",
        extendEnv: true,
        env: {
          STORM_BACKEND: "real",
          STORM_TERMINALS: "in-process",
          STORM_HOST: "127.0.0.1",
          STORM_PORT: "0",
          STORM_DATA_DIR: data,
          STORM_CLAUDE_AUTH: undefined
        }
      })
    )
    .pipe(Effect.mapError(failed("smoke-start the server")))
  const smokePort = yield* portIn(data)
  yield* answering(`http://127.0.0.1:${smokePort}/`)
})

const running = Effect.fn("deploy.running")(function* (places: Places, shas: ReadonlyArray<string>) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner

  const active = yield* Effect.forEach(shas, (sha) =>
    spawner
      .exitCode(ChildProcess.make("systemctl", ["--user", "is-active", "--quiet", `${places.holder}@${sha}`]))
      .pipe(
        Effect.map((code) => (code === 0 ? [sha] : [])),
        Effect.orElseSucceed(() => [])
      )
  )

  return yield* Effect.forEach(active.flat(), (sha) => decodeSha(sha).pipe(Effect.option)).pipe(
    Effect.map((all) => all.flatMap(Option.toArray))
  )
})

const pruned = Effect.fn("deploy.pruned")(function* (places: Places, history: History, current: Option.Option<Sha>) {
  const fs = yield* FileSystem.FileSystem
  const present = yield* fs.readDirectory(places.releases).pipe(Effect.mapError(failed("list the releases")))
  const holders = yield* running(places, present)
  const gone = prunable(history, present, current, holders)
  yield* Effect.forEach(gone, (name) =>
    Console.log(`deploy: remove the old release ${name}`).pipe(
      Effect.andThen(fs.remove(`${places.releases}/${name}`, { recursive: true, force: true })),
      Effect.mapError(failed(`remove the old release ${name}`))
    )
  )
})

const switched = Effect.fn("deploy.switched")(function* (
  places: Places,
  history: History,
  strays: ReadonlyArray<string>,
  sha: Sha
) {
  yield* Effect.forEach(strays, (old) => user("disable an older holder", "disable", `${places.holder}@${old}`))
  yield* pointed(places, sha)
  yield* historyKept(places, deployed(history, sha))
  yield* shown("restart Storm", user("restart Storm", "restart", places.service))
  yield* answering(places.live)
})

const restored = Effect.fn("deploy.restored")(function* (
  places: Places,
  history: History,
  current: Option.Option<Sha>,
  strays: ReadonlyArray<string>,
  sha: Sha,
  error: DeployFailed
) {
  yield* Console.error(`deploy: could not ${error.step}: ${error.why}. Going back to the release that was running.`)
  yield* user("stop the new holder", "disable", "--now", `${places.holder}@${sha}`)
  yield* Effect.forEach(strays, (old) => user("enable an older holder again", "enable", `${places.holder}@${old}`))
  yield* Effect.forEach(Option.toArray(current), (old) => pointed(places, old))
  yield* historyKept(places, history)
  yield* user("restart Storm", "restart", places.service)
  yield* answering(places.live)

  return yield* new DeployFailed({ step: error.step, why: `${error.why}; the previous release is running again` })
})

const lineShown = (line: string): string => (line.startsWith("  ") ? line : `deploy: ${line}`)

const told = Effect.fn("deploy.told")(function* (places: Places, current: Option.Option<Sha>, next: Sha) {
  if (Option.isNone(current)) return yield* Console.log("deploy: the first release, so nothing to compare with")

  const change = yield* changeBetween(places.source, current.value, next).pipe(
    Effect.mapError(failed("compare the releases"))
  )

  yield* Console.log(summary(change).map(lineShown).join("\n"))
})

const deploy = Effect.fn("deploy.deploy")(function* (places: Places, commit: string, dryRun: boolean) {
  const sha = yield* resolved(places, commit)
  const current = yield* currentIn(places)
  const history = yield* historyIn(places)

  if (Option.contains(current, sha)) return yield* Console.log(`deploy: ${sha} is already running`)
  yield* told(places, current, sha)

  if (dryRun) return
  yield* unitsChecked(places, sha)
  yield* built(places, sha)
  yield* Effect.scoped(smoked(places, sha))
  const strays = yield* enabledHolders(places, sha)
  yield* shown(
    `start the terminal holder for ${sha}`,
    user("start the new holder", "enable", "--now", `${places.holder}@${sha}`)
  )
  yield* switched(places, history, strays, sha).pipe(
    Effect.catchTag("DeployFailed", (error) => restored(places, history, current, strays, sha, error))
  )
  yield* pruned(places, deployed(history, sha), Option.some(sha))
  yield* Console.log(`deploy: ${sha} is live on port ${places.port}`)
})

const rollback = Effect.fn("deploy.rollback")(function* (places: Places) {
  const history = yield* historyIn(places)
  const current = yield* currentIn(places)

  const from = yield* Effect.fromOption(current).pipe(
    Effect.mapError(() => new DeployFailed({ step: "roll back", why: "current points at no release" }))
  )

  const to = yield* Effect.fromOption(previous(history, from)).pipe(
    Effect.mapError(() => new DeployFailed({ step: "roll back", why: `no release was deployed before ${from}` }))
  )

  yield* told(places, current, to)
  yield* pointed(places, to)
  yield* historyKept(places, rolledBack(history, from))
  yield* shown(`restart Storm on ${to}`, user("restart Storm", "restart", places.service))
  yield* answering(places.live)
  yield* Console.log(`deploy: rolled back from ${from} to ${to}, live on port ${places.port}`)
})

const command = Command.make(
  "deploy",
  {
    commit: Argument.String("commit").pipe(
      Argument.withDescription("the commit to deploy (default origin/main)"),
      Argument.withDefault("origin/main")
    ),
    dryRun: Flag.Boolean("dry-run").pipe(
      Flag.withDescription("say what the deploy would ship, then stop"),
      Flag.withDefault(false)
    ),
    rollback: Flag.Boolean("rollback").pipe(
      Flag.withDescription("point current at the release before it and restart Storm"),
      Flag.withDefault(false)
    ),
    source: Flag.String("source").pipe(
      Flag.withDescription("the clone to export releases from (default <root>/storm)"),
      Flag.optional
    ),
    root: Flag.String("root").pipe(
      Flag.withDescription("the folder that holds releases, current and the history (default ~/deploy)"),
      Flag.optional
    ),
    service: Flag.String("service").pipe(Flag.withDescription("the Storm user unit"), Flag.withDefault("storm")),
    holder: Flag.String("holder").pipe(
      Flag.withDescription("the holder unit template, without @"),
      Flag.withDefault("storm-holder")
    ),
    port: Flag.Int("port").pipe(Flag.withDescription("the port the Storm unit serves"), Flag.withDefault(4310))
  },
  (options) =>
    Effect.gen(function* () {
      const places = yield* placesFor(options)

      return yield* options.rollback ? rollback(places) : deploy(places, options.commit, options.dryRun)
    }).pipe(
      Effect.catchTag("DeployFailed", (error) =>
        Console.error(`deploy: could not ${error.step}: ${error.why}. The running Storm was left as it was.`).pipe(
          Effect.andThen(Effect.sync(() => process.exit(1)))
        )
      )
    )
)

BunRuntime.runMain(Command.run(command, { version: "1" }).pipe(Effect.provide(BunServices.layer)))
