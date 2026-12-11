import { assert, describe, it } from "@effect/vitest"
import { Definition, Node } from "@storm/graph/Definition.ts"
import { NodeActor, PersonActor } from "@storm/kernel/Actor.ts"
import { NodeName, PersonHandle } from "@storm/kernel/Ids.ts"
import { asPerson, peopleIn } from "./People.ts"

const humansIn = (definition: Definition): ReadonlyArray<string> =>
  Object.entries(definition.nodes).flatMap(([name, node]) => (Node.isAnyOf(["Human"])(node) ? [name] : []))

const othersIn = (definition: Definition): ReadonlyArray<string> =>
  Object.entries(definition.nodes).flatMap(([name, node]) => (Node.isAnyOf(["Human"])(node) ? [] : [name]))

describe("people in the graph", () => {
  it.prop(
    "a Human node and a person with its handle read as the same actor, whatever name the person was stored under",
    { definition: Definition, storedName: PersonActor.fields.name, storedRole: PersonActor.fields.role },
    ({ definition, storedName, storedRole }) => {
      const read = asPerson(peopleIn(definition))

      humansIn(definition).forEach((name) => {
        const asNode = read(NodeActor.make({ node: NodeName.make(name) }))
        const asStored = read(PersonActor.make({ handle: PersonHandle.make(name), name: storedName, role: storedRole }))

        assert.deepStrictEqual(asNode, asStored)
        assert.strictEqual(asNode._tag, "Person")
      })
    }
  )

  it.prop("every other node keeps its own actor", { definition: Definition }, ({ definition }) => {
    const read = asPerson(peopleIn(definition))

    othersIn(definition).forEach((name) => {
      const actor = NodeActor.make({ node: NodeName.make(name) })
      assert.deepStrictEqual(read(actor), actor)
    })
  })
})
