import { Node } from "@storm/graph/Definition.ts"
import type { Definition } from "@storm/graph/Definition.ts"
import { Actor, PersonActor } from "@storm/kernel/Actor.ts"
import { PersonHandle } from "@storm/kernel/Ids.ts"

export type People = ReadonlyMap<string, PersonActor>

const ownsAWindow = (definition: Definition, name: string): boolean =>
  Object.values(definition.nodes).some((node) => Node.isAnyOf(["Window"])(node) && node.owner === name)

export const peopleIn = (definition: Definition): People =>
  new Map(
    Object.entries(definition.nodes).flatMap(([name, node]) =>
      Node.isAnyOf(["Human"])(node)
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
  if (Actor.isAnyOf(["Node"])(actor)) return actor.node

  if (Actor.isAnyOf(["Person"])(actor)) return actor.handle

  return undefined
}

export const asPerson =
  (people: People) =>
  (actor: Actor): Actor => {
    const name = nameOf(actor)

    if (name === undefined) return actor

    return people.get(name) ?? actor
  }
