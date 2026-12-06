import { Predicate } from "effect"
import type { Component, Mountable } from "../View.ts"
import * as Diagnostics from "./said.ts"

export const TypeId = "~spar/Component"

export const isComponent = <Props, E, R>(
  mountable: Mountable<Props, E, R>,
): mountable is Component<Props, E, R> => Predicate.hasProperty(mountable, TypeId)

export const atOf = (body: object): string => String(Reflect.get(body, "~spar/at") ?? "")

export const nameOf = (body: { readonly name: string }): string => {
  if (body.name === "") throw new Error(Diagnostics.text("SPAR_COMPONENT_WITHOUT_A_NAME"))

  return body.name
}
