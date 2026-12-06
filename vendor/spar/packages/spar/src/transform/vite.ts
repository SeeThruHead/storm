import { Option, Schema } from "effect"
import { readFileSync } from "node:fs"
import * as App from "./app.ts"
import { check, checkAll, checkNames, format, isViewFile } from "./check.ts"
import { nameComponents } from "./names.ts"
import type { Options } from "./names.ts"
import { writtenBy } from "./writtenBy.ts"

const viewProblems = (source: string, id: string) => {
  if (isViewFile(id)) return check(id, source)

  return isTypeScript(id) ? checkNames(fileOf(id), source) : []
}

const appProblems = (source: string, id: string, root: string | undefined) =>
  App.isAppFile(id, root) ? App.check(id, source) : []

const rootOf = (context: unknown): string | undefined =>
  Option.getOrUndefined(
    Option.map(
      Schema.decodeUnknownOption(
        Schema.Struct({
          environment: Schema.Struct({ config: Schema.Struct({ root: Schema.String }) }),
        }),
      )(context),
      ({ environment }) => environment.config.root,
    ),
  )

const isTypeScript = (id: string): boolean => /\.tsx?(\?|$)/.test(id)

const isSource = (id: string): boolean => isTypeScript(id) && !id.includes("/node_modules/")

const fileOf = (id: string): string => id.replace(/\?.*$/, "")

export const wholeProgram = (ids: ReadonlyArray<string>): string =>
  format(
    checkAll(
      ids
        .filter(isSource)
        .map(fileOf)
        .map((file) => ({ file, source: readFileSync(file, "utf8") })),
    ),
  )

type Tests = { readonly defineCacheKeyGenerator: (key: () => string) => void }

const plugin = (
  problemsIn: (source: string, id: string, root: string | undefined) => string,
  options: Options,
) =>
  ({
    name: "spar-jsx",
    enforce: "pre",
    configureVitest: ({ defineCacheKeyGenerator }: Tests): void => {
      const key = writtenBy(options)

      defineCacheKeyGenerator(() => key)
    },
    buildEnd(this: { readonly getModuleIds: () => Iterable<string> }) {
      const problems = wholeProgram([...this.getModuleIds()])
      if (problems !== "") throw new Error(problems)
    },
    transform(
      this: unknown,
      source: string,
      id: string,
    ): { readonly code: string; readonly map: null } | null {
      const problems = problemsIn(source, id, rootOf(this))
      if (problems !== "") throw new Error(problems)
      if (!isTypeScript(id)) return null

      const code = nameComponents(fileOf(id), source, options)

      return code === source ? null : { code, map: null }
    },
  }) as const

export const sparJsxWith = (options: Options) =>
  plugin(
    (source, id, root) => format([...viewProblems(source, id), ...appProblems(source, id, root)]),
    options,
  )

export const sparJsx = sparJsxWith({})

export const sparRenderWith = (options: Options) =>
  plugin((source, id) => format(viewProblems(source, id)), options)

export const sparRender = sparRenderWith({})
