import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { Effect, Option } from "effect"
import { commitsIn, moved } from "./releases.ts"
import type { Change, Sha } from "./releases.ts"

const repositoryUnset = {
  GIT_DIR: undefined,
  GIT_WORK_TREE: undefined,
  GIT_INDEX_FILE: undefined,
  GIT_COMMON_DIR: undefined,
  GIT_OBJECT_DIRECTORY: undefined,
  GIT_PREFIX: undefined
}

export const gitCommand = (
  directory: string,
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string>> = {}
) => ChildProcess.make("git", ["-C", directory, ...args], { env: { ...repositoryUnset, ...env }, extendEnv: true })

export const gitWith =
  (env: Readonly<Record<string, string>>, options: ReadonlyArray<string> = []) =>
  (directory: string, ...args: ReadonlyArray<string>) =>
    ChildProcessSpawner.ChildProcessSpawner.use((spawner) =>
      spawner.string(gitCommand(directory, [...options, ...args], env))
    ).pipe(Effect.map((output) => output.trim()))

export const git = gitWith({})

const textAt = (source: string, sha: Sha, file: string) =>
  git(source, "show", `${sha}:${file}`).pipe(
    Effect.option,
    Effect.map((text) => Option.filter(text, (found) => found !== ""))
  )

const isAhead = (source: string, live: Sha, next: Sha) =>
  ChildProcessSpawner.ChildProcessSpawner.use((spawner) =>
    spawner.exitCode(gitCommand(source, ["merge-base", "--is-ancestor", live, next]))
  ).pipe(Effect.map((code) => code === 0))

const idOf = (file: string): string => file.slice(file.lastIndexOf("/") + 1, -".md".length)

export const changeBetween = Effect.fn("shipped.changeBetween")(function* (source: string, live: Sha, next: Sha) {
  const ahead = yield* isAhead(source, live, next)
  const range = ahead ? `${live}..${next}` : `${next}..${live}`
  const log = yield* git(source, "log", "--format=%h%x09%s", range)
  const changed = yield* git(source, "diff", "--name-only", live, next, "--", ".tickets")
  const files = changed.split("\n").filter((file) => file.endsWith(".md"))

  const tickets = yield* Effect.forEach(files, (file) =>
    Effect.all({
      id: Effect.succeed(idOf(file)),
      running: textAt(source, live, file),
      next: textAt(source, next, file)
    })
  )

  const change: Change = { running: live, next, ahead, commits: commitsIn(log), tickets: moved(tickets) }

  return change
})
