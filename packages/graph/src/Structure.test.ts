import { assert, describe, it } from "@effect/vitest"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Predicate, Schema } from "effect"
import { Definition, Level, Node, Role, merge } from "./Definition.ts"
import { team } from "./Preset.ts"
import * as Structure from "./Structure.ts"

const node = (name: string) => NodeName.make(name)

const decoded = Schema.decodeUnknownSync(Definition)

const has = (definition: Definition, name: string): boolean => Object.hasOwn(definition.nodes, name)

const crew: Definition = merge(
  decoded({
    nodes: {
      shane: Node.cases.Human.make({ display: "Shane" }),
      storm: Node.cases.Group.make({ display: "Storm", level: Level.make("slice"), boundary: "home" })
    },
    edges: []
  }),
  team(node("storm"), node("shane"))
)

const withNodes = (definition: Definition, nodes: Readonly<Record<string, unknown>>): Definition =>
  merge(definition, decoded({ nodes, edges: [] }))

const circle = withNodes(crew, {
  outer: Node.cases.Group.make({
    in: NodeName.make("inner"),
    display: "Outer",
    level: Level.make("team"),
    boundary: "home"
  }),
  inner: Node.cases.Group.make({
    in: NodeName.make("outer"),
    display: "Inner",
    level: Level.make("team"),
    boundary: "home"
  })
})

const tagsOf = (problems: ReadonlyArray<Structure.Problem>): ReadonlyArray<string> =>
  problems.map((problem) => problem._tag)

const containerOf = (value: Node): string | undefined => (Node.isAnyOf(["Human"])(value) ? undefined : value.in)

const ownerOf = (value: Node): string | undefined =>
  Node.isAnyOf(["Window", "Terminal"])(value) ? value.owner : undefined

const pointsAway = (definition: Definition, name: string | undefined): boolean =>
  name !== undefined && !has(definition, name)

const looseEnds = (definition: Definition): number =>
  definition.edges.filter((edge) => !has(definition, edge.from) || !has(definition, edge.to)).length +
  Object.values(definition.nodes).filter((value) => pointsAway(definition, containerOf(value))).length +
  Object.values(definition.nodes).filter((value) => pointsAway(definition, ownerOf(value))).length

describe("Structure", () => {
  it("finds nothing wrong with the preset team in its slice, owned by a person", () => {
    assert.deepStrictEqual(Structure.problems(crew), [])
  })

  it.prop(
    "names every edge, container and owner that points at a node that is not there, and nothing else",
    { definition: Definition },
    ({ definition }) => {
      const missing = Structure.problems(definition).flatMap((problem) =>
        Structure.Problem.isAnyOf(["MissingEnd"])(problem) ? [problem] : []
      )

      assert.strictEqual(missing.length, looseEnds(definition))
      missing.forEach((problem) => {
        assert.isFalse(has(definition, problem.missing))
        assert.include([problem.from, problem.to], problem.missing)
      })
    }
  )

  it("refuses nodes that sit inside each other in a circle, naming them", () => {
    const found = Structure.refusals(circle)
    const [first] = found
    const path = Predicate.isTagged(first, "ContainmentCycle") ? first.path : []

    assert.deepStrictEqual(tagsOf(found), ["ContainmentCycle"])
    assert.sameMembers([...new Set(path)], [node("outer"), node("inner")])
    assert.strictEqual(path.at(0), path.at(-1))
    assert.match(first === undefined ? "" : Structure.said(first), /in a circle: \w+ in \w+ in \w+\.$/)
  })

  it("names a node nothing a person or a schedule starts can reach, without refusing it", () => {
    const lonely = withNodes(crew, {
      hermit: Node.cases.Agent.make({ in: NodeName.make("storm"), role: Role.make("hermit") })
    })

    assert.deepStrictEqual(Structure.problems(lonely), [Structure.Unreachable.make({ node: node("hermit") })])
    assert.deepStrictEqual(Structure.refusals(lonely), [])
  })

  it("counts a schedule as a start, so what it wakes is reached", () => {
    const woken = merge(
      withNodes(crew, {
        nightly: Node.cases.Schedule.make({ in: NodeName.make("storm"), display: "Nightly", cron: "0 7 * * *" }),
        hermit: Node.cases.Agent.make({ in: NodeName.make("storm"), role: Role.make("hermit") })
      }),
      decoded({ nodes: {}, edges: [{ kind: "wakes", from: "nightly", to: "hermit" }] })
    )

    assert.deepStrictEqual(Structure.problems(woken), [])
  })

  it("walks a node's containers from the nearest out, and a container's members", () => {
    const placed = Structure.of(
      withNodes(crew, {
        home: Node.cases.Group.make({ display: "Home", level: Level.make("boundary"), boundary: "home" }),
        storm: Node.cases.Group.make({
          in: NodeName.make("home"),
          display: "Storm",
          level: Level.make("slice"),
          boundary: "home"
        })
      })
    )

    assert.deepStrictEqual(Structure.containers(placed, node("storm-pm")), [node("storm"), node("home")])
    assert.deepStrictEqual(Structure.containers(placed, node("home")), [])
    assert.deepStrictEqual(Structure.containers(placed, node("nobody")), [])
    assert.deepStrictEqual(Structure.members(placed, node("home")), [node("storm")])
    assert.includeMembers([...Structure.members(placed, node("storm"))], [node("storm-pm"), node("storm-window")])
  })

  it("stops walking containers that sit inside each other in a circle", () => {
    assert.deepStrictEqual(Structure.containers(Structure.of(circle), node("outer")), [node("inner")])
  })

  it("draws the wiring as a left-to-right Mermaid flowchart with each edge's kind", () => {
    const drawn = Structure.mermaid(crew)

    assert.match(drawn, /^flowchart LR/)
    assert.include(drawn, '"storm-pm"')
    assert.include(drawn, '|"talks"|')
    assert.include(drawn, '|"reports"|')
  })
})
