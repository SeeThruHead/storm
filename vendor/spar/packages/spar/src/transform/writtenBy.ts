import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import type { Options } from "./names.ts"

const here = import.meta.dirname

const sources = (): ReadonlyArray<string> =>
  readdirSync(here)
    .toSorted()
    .map((name) => `${name}\n${readFileSync(join(here, name), "utf8")}`)

export const digestOf = (parts: ReadonlyArray<string>): string =>
  createHash("sha256").update(parts.join("\n")).digest("hex")

export const writtenBy = ({ locations = true }: Options): string =>
  digestOf([...sources(), String(locations)])
