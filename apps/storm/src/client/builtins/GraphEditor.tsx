import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.tsx"
import { EdgeKind } from "@storm/graph/Definition.ts"
import { NodeName } from "@storm/kernel/Ids.ts"
import { Effect, Option, Schema } from "effect"
import { Events, For, Props, Reactive, Show, UiState, compose, withEffectProps, withProps } from "spar"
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

const PropertyInput = compose(
  withProps({ field: Props.Reactive(FieldShape) }),
  withEffectProps(
    Effect.fnUntraced(function* (props: { readonly field: Reactive.Reactive<typeof FieldShape.Type> }) {
      const first = yield* props.field.get
      const value = yield* UiState.make("value", Schema.String, first.value)

      return {
        value,
        label: first.label,
        name: first.key,
        onType: (event: Typing) => UiState.set(value, event.currentTarget.value)
      }
    })
  )
)((props) => (
  <label>
    {props.label}
    <input name={props.name} value={props.value} onInput={props.onType} autocomplete="off" />
  </label>
))

const edgeChoices = EdgeKind.literals.map((kind) => ({ value: kind, label: edgeWords[kind] }))

const addChoices = addable.map((kind) => ({ value: kind, label: kindWords[kind] }))

export const GraphEditor = define({
  name: "storm/graph-editor",
  options: NoOptions,
  publishes: noEvents,
  view: compose(
    withProps({ options: NoOptions }),
    withEffectProps(
      Effect.fnUntraced(function* () {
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
          noSelection: sdk.live.select((state) => selectedNode(state) === undefined),
          heading: sdk.live.select((state) => `Properties of ${state.viewer.editor.selected ?? ""}`),
          fields: sdk.live.select(propertyFields),
          nothingToChange: sdk.live.select(
            (state) => selectedNode(state) !== undefined && propertyFields(state).length === 0
          ),
          adding: sdk.live.select((state) => state.viewer.editor.form === "add"),
          connecting: sdk.live.select((state) => state.viewer.editor.form === "connect"),
          notice: sdk.live.select((state) => state.viewer.editor.notice),
          canUndo: sdk.live.select((state) => state.viewer.editor.undo.length > 0),
          undoLabel: sdk.live.select((state) => `Undo: ${state.viewer.editor.undo.at(-1)?.label ?? ""}`),
          asking: sdk.live.select((state) => state.viewer.editor.asking !== null),
          askTitle: sdk.live.select(
            (state) => `Removing ${state.viewer.editor.asking?.node ?? ""} now would lose work:`
          ),
          reasons: sdk.live.select((state) => state.viewer.editor.asking?.reasons ?? []),
          keep: sdk.commands.run(keepNode, {}),
          removeAnyway: sdk.commands.run(confirmRemoval, {}),
          onPick: (name: string) => sdk.commands.run(selectGraphNode, { node: NodeName.make(name) }),
          onAdd: (event: Submit) => sdk.commands.run(addGraphNode, { fields: fieldsIn(event.currentTarget) }),
          onConnect: (event: Submit) => sdk.commands.run(connectGraph, { fields: fieldsIn(event.currentTarget) }),
          onSave: (event: Submit) => sdk.commands.run(saveGraphNode, { fields: fieldsIn(event.currentTarget) }),
          onKey: (event: Press) => {
            const action = plain(event) ? keyed[event.key] : undefined
            if (action === undefined) return []
            return [Effect.sync(() => event.preventDefault()), run[action]]
          }
        }
      })
    )
  )((props) => (
    <aside class="graph-editor" aria-label="Graph editor">
      <div class="ge-tools" role="group" aria-label="Edit the graph">
        <button type="button" class="tl-follow" onClick={props.add}>
          Add a node <kbd>n</kbd>
        </button>
        <button type="button" class="tl-follow" onClick={props.connect}>
          Connect <kbd>e</kbd>
        </button>
        <button type="button" class="tl-follow" onClick={props.remove} disabled={props.noSelection}>
          Remove <kbd>Delete</kbd>
        </button>
        <Show when={props.canUndo}>
          <button type="button" class="tl-follow" onClick={props.undo}>
            {props.undoLabel} <kbd>u</kbd>
          </button>
        </Show>
      </div>
      <p class="ge-notice" role="status">
        {props.notice}
      </p>
      <Show when={props.adding}>
        <form class="ge-form" aria-label="Add a node" onSubmit={Events.prevent(props.onAdd)}>
          <label>
            Kind
            <select name="kind" aria-label="Kind">
              <For each={Reactive.succeed(addChoices)} by={(choice) => choice.value}>
                {(choice) => (
                  <option value={Reactive.map(choice, (now) => now.value)}>
                    {Reactive.map(choice, (now) => now.label)}
                  </option>
                )}
              </For>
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
              <For each={props.teams} by={(team) => team.name}>
                {(team) => (
                  <option value={Reactive.map(team, (now) => now.name)}>
                    {Reactive.map(team, (now) => now.display)}
                  </option>
                )}
              </For>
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
      </Show>
      <Show when={props.connecting}>
        <form class="ge-form" aria-label="Connect two nodes" onSubmit={Events.prevent(props.onConnect)}>
          <label>
            From
            <select name="from" aria-label="From">
              <For each={props.names} by={(name) => name}>
                {(_, name) => (
                  <option value={name} selected={Reactive.map(props.selected, (picked) => picked === name)}>
                    {name}
                  </option>
                )}
              </For>
            </select>
          </label>
          <label>
            How
            <select name="kind" aria-label="How">
              <For each={Reactive.succeed(edgeChoices)} by={(choice) => choice.value}>
                {(choice) => (
                  <option value={Reactive.map(choice, (now) => now.value)}>
                    {Reactive.map(choice, (now) => now.label)}
                  </option>
                )}
              </For>
            </select>
          </label>
          <label>
            To
            <select name="to" aria-label="To">
              <For each={props.names} by={(name) => name}>
                {(_, name) => <option value={name}>{name}</option>}
              </For>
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
      </Show>
      <ul
        class="ge-list"
        role="listbox"
        aria-label="Nodes"
        tabIndex={0}
        aria-activedescendant={Reactive.map(props.selected, (name) => (name === "" ? "" : `node-${name}`))}
        onKeydown={props.onKey}
      >
        <For each={props.nodes} by={(one) => one.name}>
          {(one, name) => (
            <li
              id={`node-${name}`}
              role="option"
              class="ge-row"
              aria-selected={Reactive.map(props.selected, (picked) => String(picked === name))}
              onClick={props.onPick(name)}
            >
              <span class="ge-name">{name}</span>
              <span class="ge-kind">{Reactive.map(one, describe)}</span>
            </li>
          )}
        </For>
      </ul>
      <Show when={props.hasSelected}>
        <form class="ge-form" aria-label={props.heading} onSubmit={Events.prevent(props.onSave)}>
          <h3>{props.heading}</h3>
          <For each={props.fields} by={(one) => one.id}>
            {(one) => <PropertyInput field={one} />}
          </For>
          <Show when={props.nothingToChange}>
            <p class="muted">Nothing to change on this node.</p>
          </Show>
          <div class="ge-form-foot">
            <button type="submit" class="btn primary">
              Save
            </button>
          </div>
        </form>
      </Show>
      <Show when={props.asking}>
        <Dialog title="Remove this node?" onClose={props.keep}>
          <p>{props.askTitle}</p>
          <ul class="ge-reasons">
            <For each={props.reasons} by={(reason) => reason}>
              {(reason) => <li>{reason}</li>}
            </For>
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
      </Show>
    </aside>
  ))
})
