import { describe, expect, it } from "@effect/vitest"
import { fireEvent } from "@testing-library/dom"
import { Effect, Schema } from "effect"
import { Handle, UiState, View } from "spar"
import { find, mount } from "spar/testing"

const Composer = Effect.fn("Composer")(
  function* () {
    const draft = yield* UiState.make("draft", Schema.String, "hi  there")
    const field = yield* Handle.make
    const agree = yield* Handle.make
    const send = yield* Handle.make

    return {
      draft: UiState.value(draft),
      field,
      agree,
      send,
      mention: [UiState.set(draft, "hi @ada there"), Handle.focus(field), Handle.select(field, 7)],
      pickName: Handle.select(field, 4, 7),
      selectOthers: [Handle.select(agree, 1), Handle.select(send, 0, 2)],
    }
  },
  Effect.map(
    View.of((props) => (
      <main>
        <textarea aria-label="Message" ref={props.field} value={props.draft} />
        <input type="checkbox" aria-label="Agree" ref={props.agree} />
        <button ref={props.send} onClick={props.mention}>
          Mention
        </button>
        <button onClick={props.pickName}>Pick name</button>
        <button onClick={props.selectOthers}>Select others</button>
      </main>
    )),
  ),
)

const selection = (node: HTMLElement) =>
  node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement
    ? {
        value: node.value,
        start: node.selectionStart,
        end: node.selectionEnd,
        picked: node.value.slice(node.selectionStart ?? 0, node.selectionEnd ?? 0),
      }
    : null

const click = (name: string) =>
  Effect.flatMap(find("button", name), (button) => Effect.sync(() => fireEvent.click(button)))

describe("Handle.select", () => {
  it.effect("puts the caret where it is asked after the bound value is rewritten", () =>
    Effect.gen(function* () {
      yield* mount(Composer)

      const field = yield* find("textbox", "Message")

      yield* click("Mention")
      expect(selection(field)).toEqual({ value: "hi @ada there", start: 7, end: 7, picked: "" })
      expect(document.activeElement).toBe(field)

      yield* click("Pick name")
      expect(selection(field)?.picked).toBe("ada")
    }),
  )

  it.effect("leaves an element that holds no text selection as it was", () =>
    Effect.gen(function* () {
      yield* mount(Composer)
      yield* click("Select others")

      const agree = yield* find("checkbox", "Agree")

      expect(selection(agree)).toEqual({ value: "on", start: null, end: null, picked: "" })
      expect(yield* find("button", "Mention")).toBeDefined()
    }),
  )
})
