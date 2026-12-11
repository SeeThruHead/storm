import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.tsx"
import { EdgeKind } from "@storm/graph/Definition.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Option, Schema } from "effect"
import { Events, UiState, View } from "spar"
import type { Reactive } from "spar"
import { define, noEvents } from "../shell/Component.ts"
import {
  addGraphNode,
  confirmRemoval,
  connectGraph,
  keepNode,
  moveGraphSelection,
  openGraphForm,
  removeGraphNode,
  saveGraphNode,
  selectGraphNode,
  undoGraph
} from "../shell/GraphCommands.ts"
import { addable, edgeWords, fieldsOf, groups, kindWords, listed } from "../shell/GraphEditing.ts"
import type { Field, Fields, Listed } from "../shell/GraphEditing.ts"
import type { LiveState } from "../shell/Live.ts"
import { Sdk } from "../shell/Sdk.ts"

const NoOptions = Schema.Struct({})

const decodeFields = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.String))

const fieldsIn = (form: HTMLFormElement): Fields =>
  Option.getOrElse(decodeFields(Object.fromEntries(new FormData(form))), () => ({}))

type Submit = SubmitEvent & { readonly currentTarget: HTMLFormElement }

type Press = KeyboardEvent & { readonly currentTarget: HTMLElement }

const plain = (event: Press): boolean => !event.ctrlKey && !event.metaKey && !event.altKey

const keyed: Readonly<Record<string, "down" | "up" | "add" | "connect" | "remove" | "undo" | "close">> = {
  j: "down",
  ArrowDown: "down",
  k: "up",
  ArrowUp: "up",
  n: "add",
  e: "connect",
  Delete: "remove",
  Backspace: "remove",
  u: "undo",
  Escape: "close"
}

const selectedNode = (state: LiveState) => {
  const name = state.viewer.editor.selected
  const node = name === null ? undefined : state.graph.nodes[name]

  return node === undefined || name === null ? undefined : { name, node }
}

const propertyFields = (state: LiveState): ReadonlyArray<Field & { readonly id: string }> => {
  const picked = selectedNode(state)

  if (picked === undefined) return []

  return fieldsOf(picked.node).map((one) => ({ ...one, id: `${picked.name}|${one.key}` }))
}

const describe = (one: Listed): string =>
  one.group === "" ? kindWords[one.kind] : `${kindWords[one.kind]} in ${one.group}`

const FieldShape = Schema.Struct({ key: Schema.String, label: Schema.String, value: Schema.String, id: Schema.String })

type Typing = Event & { readonly currentTarget: HTMLInputElement }

const PropertyInput = Effect.fn("PropertyInput")(
  function* (props: { readonly field: Reactive.Reactive<typeof FieldShape.Type> }) {
    const first = yield* props.field.get
    const value = yield* UiState.make("value", Schema.String, first.value)

    return {
      value: UiState.value(value),
      label: first.label,
      name: first.key,
      onType: (event: Typing) => UiState.set(value, event.currentTarget.value)
    }
  },
  Effect.map(
    View.of((props) => (
      <label>
        {props.label}
        <input name={props.name} value={props.value} onInput={props.onType} autocomplete="off" />
      </label>
    ))
  )
)

const edgeChoices = EdgeKind.literals.map((kind) => ({ value: kind, label: edgeWords[kind] }))

const addChoices = addable.map((kind) => ({ value: kind, label: kindWords[kind] }))

export const GraphEditor = define({
  name: "storm/graph-editor",
  options: NoOptions,
  publishes: noEvents,
  view: Effect.fn("GraphEditor")(
    function* (_props: { readonly options: typeof NoOptions.Type }) {
      const sdk = yield* Sdk

      const run = {
        down: sdk.commands.run(moveGraphSelection, { by: 1 as const }),
        up: sdk.commands.run(moveGraphSelection, { by: -1 as const }),
        add: sdk.commands.run(openGraphForm, { form: "add" as const }),
        connect: sdk.commands.run(openGraphForm, { form: "connect" as const }),
        close: sdk.commands.run(openGraphForm, { form: "none" as const }),
        remove: sdk.commands.run(removeGraphNode, {}),
        undo: sdk.commands.run(undoGraph, {})
      }

      return {
        ...run,
        nodes: sdk.live.select((state) => listed(state.graph)),
        names: sdk.live.select((state) => listed(state.graph).map((one) => one.name)),
        teams: sdk.live.select((state) => groups(state.graph)),
        selected: sdk.live.select((state) => state.viewer.editor.selected ?? ""),
        hasSelected: sdk.live.select((state) => selectedNode(state) !== undefined),
        heading: sdk.live.select((state) => `Properties of ${state.viewer.editor.selected ?? ""}`),
        fields: sdk.live.select(propertyFields),
        adding: sdk.live.select((state) => state.viewer.editor.form === "add"),
        connecting: sdk.live.select((state) => state.viewer.editor.form === "connect"),
        notice: sdk.live.select((state) => state.viewer.editor.notice),
        canUndo: sdk.live.select((state) => state.viewer.editor.undo.length > 0),
        undoLabel: sdk.live.select((state) => `Undo: ${state.viewer.editor.undo.at(-1)?.label ?? ""}`),
        asking: sdk.live.select((state) => state.viewer.editor.asking !== null),
        askTitle: sdk.live.select((state) => `Removing ${state.viewer.editor.asking?.node ?? ""} now would lose work:`),
        reasons: sdk.live.select((state) => state.viewer.editor.asking?.reasons ?? []),
        keep: sdk.commands.run(keepNode, {}),
        removeAnyway: sdk.commands.run(confirmRemoval, {}),
        onPick: (node: NodeName) => sdk.commands.run(selectGraphNode, { node }),
        onAdd: (event: Submit) => sdk.commands.run(addGraphNode, { fields: fieldsIn(event.currentTarget) }),
        onConnect: (event: Submit) => sdk.commands.run(connectGraph, { fields: fieldsIn(event.currentTarget) }),
        onSave: (event: Submit) => sdk.commands.run(saveGraphNode, { fields: fieldsIn(event.currentTarget) }),
        onKey: (event: Press) => {
          const action = plain(event) ? keyed[event.key] : undefined

          if (action === undefined) return []

          return [Effect.sync(() => event.preventDefault()), run[action]]
        }
      }
    },
    Effect.map(
      View.of((props) => (
        <aside class="graph-editor" aria-label="Graph editor">
          <div class="ge-tools" role="group" aria-label="Edit the graph">
            <button type="button" class="tl-follow" onClick={props.add}>
              Add a node <kbd>n</kbd>
            </button>
            <button type="button" class="tl-follow" onClick={props.connect}>
              Connect <kbd>e</kbd>
            </button>
            <button type="button" class="tl-follow" onClick={props.remove} disabled={!props.hasSelected}>
              Remove <kbd>Delete</kbd>
            </button>
            {props.canUndo ? (
              <button type="button" class="tl-follow" onClick={props.undo}>
                {props.undoLabel} <kbd>u</kbd>
              </button>
            ) : null}
          </div>
          <p class="ge-notice" role="status">
            {props.notice}
          </p>
          {props.adding ? (
            <form class="ge-form" aria-label="Add a node" onSubmit={Events.prevent(props.onAdd)}>
              <label>
                Kind
                <select name="kind" aria-label="Kind">
                  {addChoices.map((choice) => (
                    <option key={choice.value} value={choice.value}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Name
                <input name="name" autocomplete="off" />
              </label>
              <label>
                Team
                <select name="in" aria-label="Team">
                  <option value="">none</option>
                  {props.teams.map((team) => (
                    <option key={team.name} value={team.name}>
                      {team.display}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Role
                <input name="role" autocomplete="off" />
              </label>
              <div class="ge-form-foot">
                <button type="submit" class="btn primary">
                  Add
                </button>
                <button type="button" class="btn" onClick={props.close}>
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
          {props.connecting ? (
            <form class="ge-form" aria-label="Connect two nodes" onSubmit={Events.prevent(props.onConnect)}>
              <label>
                From
                <select name="from" aria-label="From">
                  {props.names.map((name) => (
                    <option key={name} value={name} selected={props.selected === name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                How
                <select name="kind" aria-label="How">
                  {edgeChoices.map((choice) => (
                    <option key={choice.value} value={choice.value}>
                      {choice.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                To
                <select name="to" aria-label="To">
                  {props.names.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <div class="ge-form-foot">
                <button type="submit" class="btn primary">
                  Connect
                </button>
                <button type="button" class="btn" onClick={props.close}>
                  Cancel
                </button>
              </div>
            </form>
          ) : null}
          <ul
            class="ge-list"
            role="listbox"
            aria-label="Nodes"
            tabIndex={0}
            aria-activedescendant={props.selected === "" ? "" : `node-${props.selected}`}
            onKeydown={props.onKey}
          >
            {props.nodes.map((one) => (
              <li
                key={one.name}
                id={`node-${one.name}`}
                role="option"
                class="ge-row"
                aria-selected={String(props.selected === one.name)}
                onClick={props.onPick(one.name)}
              >
                <span class="ge-name">{one.name}</span>
                <span class="ge-kind">{describe(one)}</span>
              </li>
            ))}
          </ul>
          {props.hasSelected ? (
            <form class="ge-form" aria-label={props.heading} onSubmit={Events.prevent(props.onSave)}>
              <h3>{props.heading}</h3>
              {props.fields.map((one) => (
                <PropertyInput key={one.id} field={View.live(one)} />
              ))}
              {props.fields.length === 0 ? <p class="muted">Nothing to change on this node.</p> : null}
              <div class="ge-form-foot">
                <button type="submit" class="btn primary">
                  Save
                </button>
              </div>
            </form>
          ) : null}
          {props.asking ? (
            <Dialog title="Remove this node?" onClose={props.keep}>
              <p>{props.askTitle}</p>
              <ul class="ge-reasons">
                {props.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <DialogFoot>
                <button type="button" class="btn" onClick={props.keep}>
                  Keep it
                </button>
                <button type="button" class="btn primary" onClick={props.removeAnyway}>
                  Remove anyway
                </button>
              </DialogFoot>
            </Dialog>
          ) : null}
        </aside>
      ))
    )
  )
})
