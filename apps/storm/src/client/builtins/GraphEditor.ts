import { Dialog, DialogFoot } from "@storm/design-system/components/Dialog.ts"
import { flag } from "@storm/design-system/aria.ts"
import { EdgeKind } from "@storm/graph/Definition.ts"
import type { NodeName } from "@storm/kernel/Ids.ts"
import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { Placed, register } from "../shell/Component.ts"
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
import type { Field, Listed } from "../shell/GraphEditing.ts"
import { LiveRead } from "../shell/Live.ts"
import type { LiveState } from "../shell/Live.ts"
import { Asking, ask, ran } from "../shell/Run.ts"

type H = Html.H<Asking>

type Choice = { readonly value: string; readonly label: string }

const closeForm = ask(openGraphForm, { form: "none" })

const keyed: ReadonlyMap<string, Asking> = new Map([
  ["j", ask(moveGraphSelection, { by: 1 })],
  ["ArrowDown", ask(moveGraphSelection, { by: 1 })],
  ["k", ask(moveGraphSelection, { by: -1 })],
  ["ArrowUp", ask(moveGraphSelection, { by: -1 })],
  ["n", ask(openGraphForm, { form: "add" })],
  ["e", ask(openGraphForm, { form: "connect" })],
  ["Delete", ask(removeGraphNode, {})],
  ["Backspace", ask(removeGraphNode, {})],
  ["u", ask(undoGraph, {})],
  ["Escape", closeForm]
])

type Press = { readonly key: string; readonly ctrl: boolean; readonly meta: boolean; readonly alt: boolean }

const plain = (press: Press): boolean => !press.ctrl && !press.meta && !press.alt

const pressed = (press: Press): Asking | undefined => (plain(press) ? keyed.get(press.key) : undefined)

const selectedNode = (state: LiveState) => {
  const name = state.viewer.editor.selected
  const node = name === null ? undefined : state.graph.nodes[name]

  return node === undefined || name === null ? undefined : { name, node }
}

type Property = Field & { readonly id: string }

const propertyFields = (state: LiveState): ReadonlyArray<Property> => {
  const picked = selectedNode(state)

  if (picked === undefined) return []

  return fieldsOf(picked.node).map((one) => ({ ...one, id: `${picked.name}|${one.key}` }))
}

const describe = (one: Listed): string =>
  one.group === "" ? kindWords[one.kind] : `${kindWords[one.kind]} in ${one.group}`

const edgeChoices: ReadonlyArray<Choice> = EdgeKind.literals.map((kind) => ({ value: kind, label: edgeWords[kind] }))

const addChoices: ReadonlyArray<Choice> = addable.map((kind) => ({ value: kind, label: kindWords[kind] }))

const options = (h: H, { choices, selected }: { readonly choices: ReadonlyArray<Choice>; readonly selected: string }) =>
  choices.map((choice) =>
    h.option
      .key(choice.value)
      .attr("value", choice.value)
      .attr("selected", selected === choice.value ? "" : undefined)
      .children(choice.label)
  )

const picker = (
  h: H,
  {
    name,
    label,
    choices,
    selected = ""
  }: {
    readonly name: string
    readonly label: string
    readonly choices: ReadonlyArray<Choice>
    readonly selected?: string
  }
) => h.label.children(label, h.select.attrs({ name, "aria-label": label }).children(options(h, { choices, selected })))

const typed = (
  h: H,
  { name, label, value = "" }: { readonly name: string; readonly label: string; readonly value?: string }
) => h.label.children(label, h.input.attrs({ name, value, autocomplete: "off" }))

const tool = (h: H, { label, keys, does }: { readonly label: string; readonly keys: string; readonly does: Asking }) =>
  h.button.attrs({ type: "button", class: "tl-follow" }).on("click", does).children(`${label} `, h.kbd.children(keys))

const Tools = (h: H, state: LiveState) => {
  const last = state.viewer.editor.undo.at(-1)

  return h.div
    .class("ge-tools")
    .attrs({ role: "group", "aria-label": "Edit the graph" })
    .children(
      tool(h, { label: "Add a node", keys: "n", does: ask(openGraphForm, { form: "add" }) }),
      tool(h, { label: "Connect", keys: "e", does: ask(openGraphForm, { form: "connect" }) }),
      tool(h, { label: "Remove", keys: "Delete", does: ask(removeGraphNode, {}) }).disabled(
        selectedNode(state) === undefined
      ),
      last === undefined ? null : tool(h, { label: `Undo: ${last.label}`, keys: "u", does: ask(undoGraph, {}) })
    )
}

const formFoot = (h: H, { submit, cancel }: { readonly submit: string; readonly cancel: boolean }) =>
  h.div
    .class("ge-form-foot")
    .children(
      h.button.attrs({ type: "submit", class: "btn primary" }).children(submit),
      cancel ? h.button.attrs({ type: "button", class: "btn" }).on("click", closeForm).children("Cancel") : null
    )

const AddForm = (h: H, state: LiveState) =>
  h.form
    .class("ge-form")
    .attr("aria-label", "Add a node")
    .on("submit", ({ fields }) => ask(addGraphNode, { fields }), { preventDefault: true })
    .children(
      picker(h, { name: "kind", label: "Kind", choices: addChoices }),
      typed(h, { name: "name", label: "Name" }),
      picker(h, {
        name: "in",
        label: "Team",
        choices: [
          { value: "", label: "none" },
          ...groups(state.graph).map((team) => ({ value: team.name, label: team.display }))
        ]
      }),
      typed(h, { name: "role", label: "Role" }),
      formFoot(h, { submit: "Add", cancel: true })
    )

const ConnectForm = (h: H, state: LiveState) => {
  const names = listed(state.graph).map((one): Choice => ({ value: one.name, label: one.name }))

  return h.form
    .class("ge-form")
    .attr("aria-label", "Connect two nodes")
    .on("submit", ({ fields }) => ask(connectGraph, { fields }), { preventDefault: true })
    .children(
      picker(h, { name: "from", label: "From", choices: names, selected: state.viewer.editor.selected ?? "" }),
      picker(h, { name: "kind", label: "How", choices: edgeChoices }),
      picker(h, { name: "to", label: "To", choices: names }),
      formFoot(h, { submit: "Connect", cancel: true })
    )
}

const NodeRow = (h: H, { one, selected }: { readonly one: Listed; readonly selected: string }) =>
  h.li
    .key(one.name)
    .attrs({ id: `node-${one.name}`, role: "option", class: "ge-row", "aria-selected": flag(selected === one.name) })
    .on("click", ask(selectGraphNode, { node: one.name }))
    .children(h.span.class("ge-name").children(one.name), h.span.class("ge-kind").children(describe(one)))

const NodeList = (h: H, state: LiveState) => {
  const selected = state.viewer.editor.selected ?? ""

  return h.ul
    .attrs({
      class: "ge-list",
      role: "listbox",
      "aria-label": "Nodes",
      tabindex: "0",
      "aria-activedescendant": selected === "" ? "" : `node-${selected}`
    })
    .on("keydown", pressed, { preventDefault: true })
    .children(listed(state.graph).map((one) => NodeRow(h, { one, selected })))
}

const Properties = (h: H, { state, name }: { readonly state: LiveState; readonly name: NodeName }) => {
  const heading = `Properties of ${name}`
  const fields = propertyFields(state)

  return h.form
    .class("ge-form")
    .attr("aria-label", heading)
    .on("submit", (submitted) => ask(saveGraphNode, { fields: submitted.fields }), { preventDefault: true })
    .children(
      h.h3.children(heading),
      fields.map((one) => typed(h, { name: one.key, label: one.label, value: one.value }).key(one.id)),
      fields.length === 0 ? h.p.class("muted").children("Nothing to change on this node.") : null,
      formFoot(h, { submit: "Save", cancel: false })
    )
}

const RemoveAsk = (h: H, asking: { readonly node: NodeName; readonly reasons: ReadonlyArray<string> }) =>
  Dialog(h, {
    title: "Remove this node?",
    onClose: ask(keepNode, {}),
    children: [
      h.p.children(`Removing ${asking.node} now would lose work:`),
      h.ul.class("ge-reasons").children(asking.reasons.map((reason) => h.li.key(reason).children(reason))),
      DialogFoot(h, {
        children: [
          h.button.attrs({ type: "button", class: "btn" }).on("click", ask(keepNode, {})).children("Keep it"),
          h.button
            .attrs({ type: "button", class: "btn primary" })
            .on("click", ask(confirmRemoval, {}))
            .children("Remove anyway")
        ]
      })
    ]
  })

export const GraphEditor = Html.component({
  name: "GraphEditor",
  props: Placed,
  model: Schema.Null,
  message: Asking,
  reads: { live: LiveRead }
}).make({
  init: () => null,
  update: { Asked: ($, request) => $.run(ran(request)) },
  view: (h) => {
    const state = h.reads.live
    const editor = state.viewer.editor
    const picked = selectedNode(state)

    return h.aside
      .class("graph-editor")
      .attr("aria-label", "Graph editor")
      .children(
        Tools(h, state),
        h.p.class("ge-notice").attr("role", "status").children(editor.notice),
        editor.form === "add" ? AddForm(h, state) : null,
        editor.form === "connect" ? ConnectForm(h, state) : null,
        NodeList(h, state),
        picked === undefined ? null : Properties(h, { state, name: picked.name }),
        editor.asking === null ? null : RemoveAsk(h, editor.asking)
      )
  }
})

export const graphEditor = register("storm/graph-editor", GraphEditor)
