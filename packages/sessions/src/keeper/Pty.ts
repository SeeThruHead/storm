import { type Cause, Effect, Queue, Schedule, Schema, type Scope, Stream } from "effect"
import type { TerminalSize } from "../Terminal.ts"

export const Command = Schema.NonEmptyArray(Schema.NonEmptyString)

export type Command = typeof Command.Type

export class PtySpawnFailed extends Schema.TaggedError<PtySpawnFailed, { readonly brand: unique symbol }>()(
  "PtySpawnFailed",
  { command: Command, reason: Schema.String }
) {
  override get message() {
    return `Could not start ${this.command.join(" ")}: ${this.reason}`
  }
}

export type PtySpec = {
  readonly command: Command
  readonly cwd: string
  readonly env: Readonly<Record<string, string>>
  readonly size: TerminalSize
}

export type Pty = {
  readonly pid: number
  readonly output: Stream.Stream<Uint8Array>
  readonly exited: Effect.Effect<number>
  readonly hangUp: Effect.Effect<number>
  readonly write: (bytes: Uint8Array) => Effect.Effect<void>
  readonly resize: (size: TerminalSize) => Effect.Effect<void>
}

type Started = {
  readonly child: Bun.Subprocess
  readonly terminal: Bun.Terminal
}

const hangUpGrace = "2 seconds"

class ProcessGone extends Schema.TaggedError<ProcessGone, { readonly brand: unique symbol }>()("ProcessGone", {
  pid: Schema.Int
}) {}

class SessionLingers extends Schema.TaggedError<SessionLingers, { readonly brand: unique symbol }>()("SessionLingers", {
  session: Schema.Int,
  members: Schema.Array(Schema.Int)
}) {}

const sweepAttempts = 100
const sweepInterval = "20 millis"

const signal = (pid: number, name: NodeJS.Signals) =>
  Effect.try({ try: () => process.kill(pid, name), catch: () => new ProcessGone({ pid }) }).pipe(Effect.ignore)

const signalGroup = (pid: number, name: NodeJS.Signals) => signal(-pid, name)

const sessionMembers = (session: number) =>
  Effect.tryPromise({
    try: () => new Response(Bun.spawn(["pgrep", "-s", String(session)], { stdout: "pipe" }).stdout).text(),
    catch: () => new SessionLingers({ session, members: [] })
  }).pipe(
    Effect.map((listed) =>
      listed
        .split("\n")
        .filter((line) => line.length > 0)
        .map(Number)
    )
  )

const killMembers = (session: number) =>
  sessionMembers(session).pipe(
    Effect.tap((members) => Effect.forEach(members, (pid) => signal(pid, "SIGKILL"), { discard: true })),
    Effect.filterOrFail(
      (members) => members.length === 0,
      (members) => new SessionLingers({ session, members })
    )
  )

const sweepSession = (session: number) =>
  killMembers(session).pipe(
    Effect.retry({ times: sweepAttempts, schedule: Schedule.spaced(sweepInterval) }),
    Effect.catch((lingering) =>
      Effect.logWarning("terminal processes outlived their session", { "session.id": session, cause: lingering })
    )
  )

const exitCodeOf = (child: Bun.Subprocess) => Effect.promise(() => child.exited)

const hasExited = (child: Bun.Subprocess) => child.exitCode !== null || child.signalCode !== null

const signalUntilExited = (child: Bun.Subprocess) =>
  signalGroup(child.pid, "SIGHUP").pipe(
    Effect.andThen(
      Effect.timeoutOrElse(exitCodeOf(child), {
        duration: hangUpGrace,
        orElse: () => signalGroup(child.pid, "SIGKILL").pipe(Effect.andThen(exitCodeOf(child)))
      })
    )
  )

const hangUpGroup = (child: Bun.Subprocess) =>
  Effect.suspend(() => (hasExited(child) ? exitCodeOf(child) : signalUntilExited(child))).pipe(
    Effect.tap(() => sweepSession(child.pid))
  )

const spawnIn = (spec: PtySpec, output: Queue.Queue<Uint8Array, Cause.Done>) =>
  Effect.try({
    try: () =>
      Bun.spawn([...spec.command], {
        cwd: spec.cwd,
        env: { ...spec.env },
        terminal: {
          cols: spec.size.cols,
          rows: spec.size.rows,
          data: (_terminal, bytes) => Queue.offerUnsafe(output, bytes),
          exit: () => Queue.endUnsafe(output)
        }
      }),
    catch: (cause) => new PtySpawnFailed({ command: spec.command, reason: String(cause) })
  }).pipe(
    Effect.flatMap((child) =>
      child.terminal === undefined
        ? Effect.die(new Error("Bun spawned a terminal program without a terminal"))
        : Effect.succeed<Started>({ child, terminal: child.terminal })
    )
  )

const release = ({ child, terminal }: Started) =>
  hangUpGroup(child).pipe(Effect.andThen(Effect.sync(() => terminal.close())))

export const spawn: (spec: PtySpec) => Effect.Effect<Pty, PtySpawnFailed, Scope.Scope> = Effect.fn("Pty.spawn")(
  function* (spec: PtySpec) {
    const output = yield* Queue.unbounded<Uint8Array, Cause.Done>()
    const { child, terminal } = yield* Effect.acquireRelease(spawnIn(spec, output), release)

    return {
      pid: child.pid,
      output: Stream.fromQueue(output),
      exited: exitCodeOf(child),
      hangUp: hangUpGroup(child),
      write: (bytes: Uint8Array) => Effect.sync(() => terminal.write(bytes)).pipe(Effect.asVoid),
      resize: (size: TerminalSize) => Effect.sync(() => terminal.resize(size.cols, size.rows))
    }
  }
)
