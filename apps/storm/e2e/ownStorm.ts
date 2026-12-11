import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type APIRequestContext, expect } from "@playwright/test"

export const sharedDataFor = (port: number): string => join(tmpdir(), `storm-e2e-shared-${port}`)

export const sharedRemoved = (port: number): void => rmSync(sharedDataFor(port), { recursive: true, force: true })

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

const sourceOf = (role: Role, data: string): string => `[${role} :${portIn(data) ?? "starting"}]`

const prefixed = (source: string, text: string): string =>
  text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => `${source} ${line}\n`)
    .join("")

const relayed = (role: Role, data: string, output: Output, onward: NodeJS.WriteStream) => (chunk: Buffer) => {
  const text = prefixed(sourceOf(role, data), chunk.toString("utf8"))
  onward.write(text)
  output.add({ text })
}

const started = (role: Role, env: Readonly<Record<string, string>>, output: Output): ChildProcess => {
  const child = spawn("bun", ["src/main.ts"], {
    env: { ...process.env, ...env, STORM_ROLE: role, STORM_LOG_LEVEL: "Debug", SHELL: "/bin/bash" },
    stdio: ["ignore", "pipe", "pipe"]
  })

  child.stdout?.on("data", relayed(role, env["STORM_DATA_DIR"] ?? "", output, process.stdout))
  child.stderr?.on("data", relayed(role, env["STORM_DATA_DIR"] ?? "", output, process.stderr))

  return child
}

const stopped = async (child: ChildProcess): Promise<void> => {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exit = once(child, "exit")
  child.kill("SIGTERM")
  await exit
}

const removed = (data: string): void => rmSync(data, { recursive: true, force: true })

const killed = async (child: ChildProcess): Promise<void> => {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exit = once(child, "exit")
  child.kill("SIGKILL")
  await exit
}

const ownerTokenFile = (data: string): string => join(data, "secrets", "shane", "storm-token")

const portFile = (data: string): string => join(data, "port")

const urlFor = (port: number): string => `http://127.0.0.1:${port}/`

const portIn = (data: string): number | undefined =>
  existsSync(portFile(data)) ? Number(readFileSync(portFile(data), "utf8")) : undefined

const hasExited = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null

const answersTo = (request: APIRequestContext, url: string, token: string): Promise<boolean> =>
  request.get(url, { headers: { cookie: `storm_token=${token}` }, maxRedirects: 0 }).then(
    (answer) => answer.status() === 200,
    () => false
  )

type Readiness = "ready" | "no port yet" | "no owner token yet" | "not answering to its own owner token"

const readiness = async (request: APIRequestContext, data: string): Promise<Readiness> => {
  const port = portIn(data)

  if (port === undefined) return "no port yet"

  if (!existsSync(ownerTokenFile(data))) return "no owner token yet"
  const token = readFileSync(ownerTokenFile(data), "utf8")

  return (await answersTo(request, urlFor(port), token)) ? "ready" : "not answering to its own owner token"
}

type Outcome = "ready" | "its server exited" | "it never answered to its own owner token"

const answering = async (request: APIRequestContext, data: string, server: ChildProcess): Promise<Outcome> => {
  const polled = expect
    .poll(() => readiness(request, data), { timeout: readyWithin })
    .toBe("ready")
    .then(
      (): Outcome => "ready",
      (): Outcome => "it never answered to its own owner token"
    )

  const ended = hasExited(server)
    ? Promise.resolve<Outcome>("its server exited")
    : once(server, "exit").then((): Outcome => "its server exited")

  return Promise.race([polled, ended])
}

type Serving = { readonly server: ChildProcess; readonly outcome: Outcome }

const serving = async (
  request: APIRequestContext,
  env: Readonly<Record<string, string>>,
  data: string,
  port: number,
  output: Output
): Promise<Serving> => {
  rmSync(portFile(data), { force: true })
  const server = started("server", { ...env, STORM_PORT: String(port) }, output)

  return { server, outcome: await answering(request, data, server) }
}

const servingOn = async (
  request: APIRequestContext,
  env: Readonly<Record<string, string>>,
  data: string,
  ports: ReadonlyArray<number>,
  output: Output
): Promise<ChildProcess> => {
  const [port = 0, ...rest] = ports
  const tried = await serving(request, env, data, port, output)

  if (tried.outcome === "ready") return tried.server

  if (tried.outcome === "its server exited" && rest.length > 0) return servingOn(request, env, data, rest, output)
  throw new Error(
    `The Storm with data ${data} never answered as itself: ${tried.outcome}. Its output:\n${textOf(output)}`
  )
}

const currentUrl = (data: string): string => urlFor(portIn(data) ?? 0)

const anyPort = [0]

const samePortFirst = (data: string): ReadonlyArray<number> => [portIn(data) ?? 0, 0]

export const ownStorm = async (
  request: APIRequestContext,
  terminals: "held" | "in-process",
  backend: (data: string) => Readonly<Record<string, string>> = () => ({})
): Promise<OwnStorm> => {
  const data = mkdtempSync(join(tmpdir(), "storm-own-"))
  const env = { ...backend(data), STORM_DATA_DIR: data, STORM_TERMINALS: terminals }
  const output: Output = new Set()
  const first = started("holder", env, output)
  const holders = new Set<ChildProcess>([first])
  const servers = new Set<ChildProcess>([await servingOn(request, env, data, anyPort, output)])

  return {
    get url() {
      return currentUrl(data)
    },
    output: () => textOf(output),
    data,
    restartServer: async () => {
      const ports = samePortFirst(data)
      await Promise.all([...servers].map(stopped))
      servers.clear()
      servers.add(await servingOn(request, env, data, ports, output))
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
      const ports = samePortFirst(data)
      const everything = [...servers, ...holders]
      await Promise.all(everything.map(killed))
      servers.clear()
      holders.clear()
      holders.add(started("holder", env, output))
      servers.add(await servingOn(request, env, data, ports, output))
    },
    stop: async () => {
      await Promise.all([...servers].map(stopped))
      await Promise.all([...holders].map(stopped))
      removed(data)
    }
  }
}

export type FreshStorm = {
  readonly url: string
  readonly data: string
  readonly output: () => string
  readonly stop: () => Promise<void>
}

export const freshStorm = async (request: APIRequestContext): Promise<FreshStorm> => {
  const data = mkdtempSync(join(tmpdir(), "storm-fresh-"))
  const output: Output = new Set()
  const env = { STORM_DATA_DIR: data, STORM_TERMINALS: "in-process" }
  const server = await servingOn(request, env, data, anyPort, output)

  return {
    url: currentUrl(data),
    data,
    output: () => textOf(output),
    stop: () => stopped(server).then(() => removed(data))
  }
}
