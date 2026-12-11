import { Edit, inverseAll } from "@storm/graph/Edit.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Array as Arr, Effect, Result, Schema } from "effect"
import { define } from "./Commands.ts"
import { EditorForm, addition, change, connection, listed, moved, reasonsToAsk, said } from "./GraphEditing.ts"
import type { Editor, Fields } from "./GraphEditing.ts"
import { Live } from "./Live.ts"
import { StormApi } from "./StormApi.ts"

const FieldsSchema = Schema.Record(Schema.String, Schema.String)

const editing = Effect.fn("GraphCommands.editing")(function* (update: (editor: Editor) => Editor) {
  const live = yield* Live
  const state = yield* live.state.get
  yield* live.commands.editorSet(update(state.viewer.editor))
})

const noticed = (notice: string) => editing((editor) => ({ ...editor, notice }))

const addedName = (edit: Edit): NodeName | null => (Edit.isAnyOf(["AddNode"])(edit) ? edit.name : null)

const made = Effect.fn("GraphCommands.made")(function* (
  edits: Arr.NonEmptyReadonlyArray<Edit>,
  undoing: string | null
) {
  const live = yield* Live
  const { call } = yield* StormApi
  const before = yield* live.state.get
  const applied = yield* call("ApplyEdits", { edits }).pipe(Effect.result)

  if (Result.isFailure(applied)) return yield* noticed(applied.failure.message)
  const undo = inverseAll(before.graph, edits)
  const label = said(Arr.headNonEmpty(edits))
  yield* live.commands.graphChanged(applied.success)
  yield* editing((editor) => ({
    ...editor,
    form: "none",
    selected: addedName(Arr.headNonEmpty(edits)) ?? editor.selected,
    asking: null,
    notice: undoing === null ? `Done: ${label}` : `Undone: ${undoing}`,
    undo:
      undoing !== null || !Arr.isReadonlyArrayNonEmpty(undo) ? editor.undo : [...editor.undo, { label, edits: undo }]
  }))
})

export const editGraph = define("graph.edit", Schema.Struct({ edits: Schema.NonEmptyArray(Edit) }), ({ edits }) =>
  made(edits, null)
)

const undone = Effect.fn("GraphCommands.undone")(function* () {
  const live = yield* Live
  const state = yield* live.state.get
  const last = state.viewer.editor.undo.at(-1)

  if (last === undefined) return yield* noticed("Nothing to undo.")
  yield* editing((editor) => ({ ...editor, undo: editor.undo.slice(0, -1) }))
  yield* made(last.edits, last.label)
})

export const undoGraph = define("graph.undo", Schema.Struct({}), () => undone())

export const selectGraphNode = define("graph.select", Schema.Struct({ node: NodeName }), ({ node }) =>
  editing((editor) => ({ ...editor, selected: node, notice: "" }))
)

const movedBy = Effect.fn("GraphCommands.movedBy")(function* (by: -1 | 1) {
  const live = yield* Live
  const state = yield* live.state.get
  const selected = moved(listed(state.graph), state.viewer.editor.selected, by)
  yield* live.commands.editorSet({ ...state.viewer.editor, selected })
})

export const moveGraphSelection = define("graph.move", Schema.Struct({ by: Schema.Literals([-1, 1]) }), ({ by }) =>
  movedBy(by)
)

export const openGraphForm = define("graph.form", Schema.Struct({ form: EditorForm }), ({ form }) =>
  editing((editor) => ({ ...editor, form, notice: "" }))
)

const fromFields = Effect.fn("GraphCommands.fromFields")(function* (edit: Result.Result<Edit, string>) {
  if (Result.isFailure(edit)) return yield* noticed(edit.failure)
  yield* made([edit.success], null)
})

export const addGraphNode = define("graph.add", Schema.Struct({ fields: FieldsSchema }), ({ fields }) =>
  fromFields(addition(fields))
)

export const connectGraph = define("graph.connect", Schema.Struct({ fields: FieldsSchema }), ({ fields }) =>
  fromFields(connection(fields))
)

const saved = Effect.fn("GraphCommands.saved")(function* (fields: Fields) {
  const live = yield* Live
  const state = yield* live.state.get
  const name = state.viewer.editor.selected
  const node = name === null ? undefined : state.graph.nodes[name]

  if (name === null || node === undefined) return yield* noticed("Pick a node first.")
  yield* fromFields(change(name, node, fields))
})

export const saveGraphNode = define("graph.save", Schema.Struct({ fields: FieldsSchema }), ({ fields }) =>
  saved(fields)
)

const removal = (node: NodeName): Arr.NonEmptyReadonlyArray<Edit> => [Edit.cases.RemoveNode.make({ name: node })]

const askedToRemove = Effect.fn("GraphCommands.askedToRemove")(function* () {
  const live = yield* Live
  const { call } = yield* StormApi
  const state = yield* live.state.get
  const node = state.viewer.editor.selected

  if (node === null) return yield* noticed("Pick a node first.")

  const reasons = yield* call("GetWaiting", { node }).pipe(
    Effect.map((waiting) => reasonsToAsk(node, waiting, state.statuses[node])),
    Effect.catchCause(() => Effect.succeed([`Storm could not check what is waiting at ${node}`]))
  )

  if (reasons.length === 0) return yield* made(removal(node), null)
  yield* editing((editor) => ({ ...editor, asking: { node, reasons } }))
})

export const removeGraphNode = define("graph.remove", Schema.Struct({}), () => askedToRemove())

const confirmed = Effect.fn("GraphCommands.confirmed")(function* () {
  const live = yield* Live
  const state = yield* live.state.get
  const asking = state.viewer.editor.asking

  if (asking === null) return
  yield* made(removal(asking.node), null)
})

export const confirmRemoval = define("graph.remove-confirm", Schema.Struct({}), () => confirmed())

export const keepNode = define("graph.remove-cancel", Schema.Struct({}), () =>
  editing((editor) => ({ ...editor, asking: null }))
)
