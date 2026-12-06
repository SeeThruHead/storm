import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type APIRequestContext, expect } from "@playwright/test"

export const sharedDataFor = (port: number): string => join(tmpdir(), `storm-e2e-shared-${port}`)

export type OwnStorm = {
  readonly url: string
  readonly data: string
  readonly output: () => string
  readonly restartServer: () => Promise<void>
  readonly startNewerHolder: () => Promise<void>
  readonly firstHolderExits: () => Promise<void>
  readonly reboot: () => Promise<void>
  readonly stop: () => Promise<void>
}

type Role = "holder" | "server"

const readyWithin = 20_000

const socketsIn = (data: string): number =>
  readdirSync(join(data, "holder"), "utf8").filter((name) => name.endsWith(".sock")).length

type Output = Set<{ readonly text: string }>

const textOf = (output: Output): string => [...output].map((chunk) => chunk.text).join("")

const relayed = (role: Role, output: Output, onward: NodeJS.WriteStream) => (chunk: Buffer) => {
  onward.write(chunk)
  output.add({ text: `[${role}] ${chunk.toString("utf8")}` })
}

const started = (role: Role, env: Readonly<Record<string, string>>, output: Output): ChildProcess => {
  const child = spawn("bun", ["src/main.ts"], {
    env: { ...process.env, ...env, STORM_ROLE: role, SHELL: "/bin/bash" },
    stdio: ["ignore", "pipe", "pipe"]
  })
  child.stdout?.on("data", relayed(role, output, process.stdout))
  child.stderr?.on("data", relayed(role, output, process.stderr))
  return child
}

const stopped = async (child: ChildProcess): Promise<void> => {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exit = once(child, "exit")
  child.kill("SIGTERM")
  await exit
}

const killed = async (child: ChildProcess): Promise<void> => {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exit = once(child, "exit")
  child.kill("SIGKILL")
  await exit
}

const ownerTokenFile = (data: string): string => join(data, "secrets", "shane", "storm-token")

const hasExited = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null

const answersTo = (request: APIRequestContext, url: string, token: string): Promise<boolean> =>
  request.get(url, { headers: { cookie: `storm_token=${token}` }, maxRedirects: 0 }).then(
    (answer) => answer.status() === 200,
    () => false
  )

type Readiness = "ready" | "no owner token yet" | "not answering to its own owner token"

const readiness = async (request: APIRequestContext, url: string, data: string): Promise<Readiness> => {
  if (!existsSync(ownerTokenFile(data))) return "no owner token yet"
  const token = readFileSync(ownerTokenFile(data), "utf8")
  return (await answersTo(request, url, token)) ? "ready" : "not answering to its own owner token"
}

type Outcome = "ready" | "its server exited" | "it never answered to its own owner token"

const answering = async (
  request: APIRequestContext,
  url: string,
  data: string,
  server: ChildProcess,
  output: Output
): Promise<void> => {
  const polled = expect
    .poll(() => readiness(request, url, data), { timeout: readyWithin })
    .toBe("ready")
    .then(
      (): Outcome => "ready",
      (): Outcome => "it never answered to its own owner token"
    )
  const ended = hasExited(server)
    ? Promise.resolve<Outcome>("its server exited")
    : once(server, "exit").then((): Outcome => "its server exited")
  const outcome = await Promise.race([polled, ended])
  if (outcome === "ready") return
  throw new Error(
    `The Storm at ${url} with data ${data} never answered as itself: ${outcome}. Its output:\n${textOf(output)}`
  )
}

export const ownStorm = async (
  request: APIRequestContext,
  port: number,
  terminals: "held" | "in-process"
): Promise<OwnStorm> => {
  const data = mkdtempSync(join(tmpdir(), "storm-own-"))
  const env = { STORM_PORT: String(port), STORM_DATA_DIR: data, STORM_TERMINALS: terminals }
  const url = `http://127.0.0.1:${port}/`
  const output: Output = new Set()
  const first = started("holder", env, output)
  const holders = new Set<ChildProcess>([first])
  const firstServer = started("server", env, output)
  const servers = new Set<ChildProcess>([firstServer])
  await answering(request, url, data, firstServer, output)

  return {
    url,
    output: () => textOf(output),
    data,
    restartServer: async () => {
      await Promise.all([...servers].map(stopped))
      servers.clear()
      const server = started("server", env, output)
      servers.add(server)
      await answering(request, url, data, server, output)
    },
    startNewerHolder: async () => {
      const before = socketsIn(data)
      holders.add(started("holder", env, output))
      await expect.poll(() => socketsIn(data), { timeout: readyWithin }).toBeGreaterThan(before)
    },
    firstHolderExits: async () => {
      await expect.poll(() => first.exitCode, { timeout: readyWithin }).toBe(0)
    },
    reboot: async () => {
      const everything = [...servers, ...holders]
      await Promise.all(everything.map(killed))
      servers.clear()
      holders.clear()
      holders.add(started("holder", env, output))
      const server = started("server", env, output)
      servers.add(server)
      await answering(request, url, data, server, output)
    },
    stop: async () => {
      await Promise.all([...servers].map(stopped))
      await Promise.all([...holders].map(stopped))
    }
  }
}

export type FreshStorm = {
  readonly url: string
  readonly data: string
  readonly output: () => string
  readonly stop: () => Promise<void>
}

export const freshStorm = async (request: APIRequestContext, port: number): Promise<FreshStorm> => {
  const data = mkdtempSync(join(tmpdir(), "storm-fresh-"))
  const url = `http://127.0.0.1:${port}/`
  const output: Output = new Set()
  const server = started(
    "server",
    { STORM_PORT: String(port), STORM_DATA_DIR: data, STORM_TERMINALS: "in-process" },
    output
  )
  await answering(request, url, data, server, output)

  return { url, data, output: () => textOf(output), stop: () => stopped(server) }
}
