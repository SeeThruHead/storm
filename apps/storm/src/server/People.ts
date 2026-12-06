import type { Definition } from "@storm/graph/Definition.ts"
import { PersonActor } from "@storm/kernel/Actor.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { PersonHandle } from "@storm/kernel/Ids.ts"

export type People = ReadonlyMap<string, PersonActor>

const ownsAWindow = (definition: Definition, name: string): boolean =>
  Object.values(definition.nodes).some((node) => node._tag === "Window" && node.owner === name)

export const peopleIn = (definition: Definition): People =>
  new Map(
    Object.entries(definition.nodes).flatMap(([name, node]) =>
      node._tag === "Human"
        ? [
            [
              name,
              PersonActor.make({
                handle: PersonHandle.make(name),
                name: node.display,
                role: ownsAWindow(definition, name) ? "owner" : "member"
              })
            ] as const
          ]
        : []
    )
  )

const nameOf = (actor: Actor): string | undefined => {
  if (actor._tag === "Node") return actor.node
  if (actor._tag === "Person") return actor.handle
  return undefined
}

export const asPerson =
  (people: People) =>
  (actor: Actor): Actor => {
    const name = nameOf(actor)
    if (name === undefined) return actor
    return people.get(name) ?? actor
  }
