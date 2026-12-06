import { spawnSync } from "node:child_process"
import { join } from "node:path"

const tool = join(import.meta.dirname, "..", "..", "..", "tools", "timing-budgets.ts")

const ran = (args: ReadonlyArray<string>): boolean =>
  spawnSync("bun", [tool, ...args], { stdio: "inherit", timeout: 20_000 }).status === 0

export const timingsIn = (outputDir: string): string => join(outputDir, "timings")

export const notJudgedTag = "@timings-not-judged"

export const timingsSaved = (storm: string, url: string, data: string, out: string): boolean =>
  ran(["save", url, "--token-file", join(data, "secrets", "shane", "storm-token"), "--out", out, "--storm", storm])

export const timingsWithinBudget = (folder: string): boolean => ran(["judge", folder])
