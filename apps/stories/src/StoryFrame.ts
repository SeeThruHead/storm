import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { ThemeStyle } from "@storm/design-system/components/ThemeStyle.ts"

export const ToolCase = Schema.Literals(["open", "closed"])

export type ToolCase = typeof ToolCase.Type

export const StoryMessage = UiSchema.TaggedEnum({
  Pressed: {},
  DialogOpened: {},
  DialogClosed: {},
  ToolToggled: { tool: ToolCase },
  Answered: { option: Schema.String },
  Stored: {},
  Jumped: { id: Schema.String }
})

export type StoryMessage = typeof StoryMessage.Type

export const StoryModel = Schema.Struct({
  dialog: Schema.Boolean,
  open: Schema.Boolean,
  closed: Schema.Boolean,
  answer: Schema.NullOr(Schema.String),
  stored: Schema.Boolean,
  jumpedTo: Schema.NullOr(Schema.String)
})

export type StoryModel = typeof StoryModel.Type

export const firstSeen: StoryModel = {
  dialog: true,
  open: true,
  closed: false,
  answer: null,
  stored: false,
  jumpedTo: null
}

export type Story = (h: Html.H<StoryMessage>, model: StoryModel) => View.Content<StoryMessage>

type Holding = { readonly title: string; readonly children: View.Input<StoryMessage> }

export const StoryFrame = (h: Html.H<StoryMessage>, { title, children }: Holding) =>
  h.div.class("story").children(ThemeStyle(h), h.main.class("story-main").children(h.h1.children(title), children))

export const StoryCase = (h: Html.H<StoryMessage>, { title, children }: Holding) =>
  h.section
    .class("story-case")
    .attr("aria-label", title)
    .children(h.h2.children(title), h.div.class("story-row").children(children))
