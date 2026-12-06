import { Context } from "effect"
import type { Scope } from "effect"

export type Path = ReadonlyArray<string>

export type Mounted = {
  readonly parent: Mounted | undefined
  readonly label: string
  readonly at: string
  readonly scope: Scope.Scope
}

export class ViewScope extends Context.Service<ViewScope, Mounted>()("spar/internal/ViewScope") {}

export const RowKey = Context.Reference<string | undefined>("spar/internal/RowKey", {
  defaultValue: () => undefined,
})

export const pathOf = (mounted: Mounted): Path =>
  mounted.parent === undefined ? [mounted.label] : [...pathOf(mounted.parent), mounted.label]

export const labelled = (name: string, key: string | undefined): string =>
  key === undefined ? name : `${name}[${key}]`
