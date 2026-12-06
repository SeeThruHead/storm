import type { BunPlugin } from "bun"
import { check, checkNames, format } from "./check.ts"
import { nameComponents } from "./names.ts"
import type { Options } from "./names.ts"

export const sparJsxWith = (options: Options): BunPlugin => ({
  name: "spar-jsx",
  setup: (build) => {
    build.onLoad({ filter: /\.tsx?$/ }, async ({ path }) => {
      const source = await Bun.file(path).text()
      const violations = path.endsWith(".tsx") ? check(path, source) : checkNames(path, source)

      if (violations.length > 0) throw new Error(format(violations))

      return {
        contents: nameComponents(path, source, options),
        loader: path.endsWith(".tsx") ? "tsx" : "ts",
      }
    })
  },
})

export const sparJsx = sparJsxWith({})
