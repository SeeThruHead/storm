import { Edit } from "@storm/graph/Edit.ts"
import { Group, Node } from "@storm/graph/Definition.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Result, Schema } from "effect"
import { define } from "./Commands.ts"
import { editGraph } from "./GraphCommands.ts"
import { Live } from "./Live.ts"
import { defaultProcess, remapped } from "./SettingsRows.ts"
import { StormApi } from "./StormApi.ts"

const noticed = Effect.fn("SettingsCommands.noticed")(function* (notice: string) {
  const live = yield* Live
  const state = yield* live.state.get
  yield* live.commands.editorSet({ ...state.viewer.editor, notice })
})

const mappingSaved = Effect.fn("SettingsCommands.mappingSaved")(function* (fields: Readonly<Record<string, string>>) {
  const live = yield* Live
  const { call } = yield* StormApi
  const state = yield* live.state.get
  const saved = yield* call("SetMapping", { mapping: remapped(state.mapping, fields) }).pipe(Effect.result)

  if (Result.isFailure(saved)) return yield* noticed(saved.failure.message)
  yield* live.commands.mappingLoaded(saved.success)
  yield* noticed("The mapping is saved.")
})

export const saveMapping = define(
  "settings.mapping",
  Schema.Struct({ fields: Schema.Record(Schema.String, Schema.String) }),
  ({ fields }) => mappingSaved(fields)
)

const decodeGroup = Schema.decodeUnknownResult(Group)

const isGroup = Node.isAnyOf(["Group"])

const withProcess = (group: Group, process: string): ReturnType<typeof decodeGroup> => {
  const others = Object.fromEntries(Object.entries(group).filter(([key]) => key !== "process"))

  return decodeGroup(process === defaultProcess ? others : { ...others, process })
}

const processChosen = Effect.fn("SettingsCommands.processChosen")(function* (team: NodeName, process: string) {
  const live = yield* Live
  const state = yield* live.state.get
  const node = state.graph.nodes[team]

  if (node === undefined || !isGroup(node)) return yield* noticed(`${team} is not a team.`)
  const changed = withProcess(node, process)

  if (Result.isFailure(changed)) return yield* noticed(`${process} is not a process Storm knows.`)
  yield* editGraph.run({ edits: [Edit.cases.ChangeNode.make({ name: team, node: changed.success })] })
})

export const chooseProcess = define(
  "settings.process",
  Schema.Struct({ team: NodeName, process: Schema.String }),
  ({ team, process }) => processChosen(team, process)
)
