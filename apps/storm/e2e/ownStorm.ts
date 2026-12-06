import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, readdirSync } from "node:fs"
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

const answering = async (request: APIRequestContext, url: string): Promise<void> => {
  await expect
    .poll(
      () =>
        request.get(url).then(
          (answer) => answer.status() < 500,
          () => false
        ),
      { timeout: readyWithin }
    )
    .toBe(true)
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
  const servers = new Set<ChildProcess>([started("server", env, output)])
  await answering(request, url)

  return {
    url,
    output: () => textOf(output),
    data,
    restartServer: async () => {
      await Promise.all([...servers].map(stopped))
      servers.clear()
      servers.add(started("server", env, output))
      await answering(request, url)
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
      servers.add(started("server", env, output))
      await answering(request, url)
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
  await answering(request, url)

  return { url, data, output: () => textOf(output), stop: () => stopped(server) }
}
