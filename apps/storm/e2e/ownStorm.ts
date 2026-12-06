import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { type APIRequestContext, expect } from "@playwright/test"

export type OwnStorm = {
  readonly url: string
  readonly restartServer: () => Promise<void>
  readonly stop: () => Promise<void>
}

type Role = "holder" | "server"

const readyWithin = 20_000

const started = (role: Role, env: Readonly<Record<string, string>>): ChildProcess =>
  spawn("bun", ["src/main.ts"], {
    env: { ...process.env, ...env, STORM_ROLE: role, SHELL: "/bin/bash" },
    stdio: ["ignore", "inherit", "inherit"]
  })

const stopped = async (child: ChildProcess): Promise<void> => {
  if (child.exitCode !== null || child.signalCode !== null) return
  const exit = once(child, "exit")
  child.kill("SIGTERM")
  await exit
}

const answering = async (request: APIRequestContext, url: string): Promise<void> => {
  await expect
    .poll(
      () =>
        request.get(url).then(
          (answer) => answer.ok(),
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
  const holder = started("holder", env)
  const servers = new Set<ChildProcess>([started("server", env)])
  await answering(request, url)

  return {
    url,
    restartServer: async () => {
      await Promise.all([...servers].map(stopped))
      servers.clear()
      servers.add(started("server", env))
      await answering(request, url)
    },
    stop: async () => {
      await Promise.all([...servers].map(stopped))
      await stopped(holder)
    }
  }
}
