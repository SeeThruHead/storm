import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import { Schema } from "effect"
import { UnsteadyList, unsteadyFolder, unsteadyLines } from "@storm/testing/Flaky.ts"

const listed = (): ReadonlyArray<string> =>
  existsSync(unsteadyFolder) ? readdirSync(unsteadyFolder).filter((name) => name.endsWith(".json")) : []

const unsteadyIn = (name: string) => Schema.decodeSync(UnsteadyList)(readFileSync(join(unsteadyFolder, name), "utf8"))

const report = (): void => {
  const lines = unsteadyLines(listed().flatMap(unsteadyIn))

  if (lines.length === 0) return
  process.stdout.write(`\n${lines.join("\n")}\nThe list is kept in ${unsteadyFolder}\n`)
}

const cleared = (): void => {
  rmSync(unsteadyFolder, { recursive: true, force: true })
}

if (Bun.argv[2] === "clear") cleared()
else report()
