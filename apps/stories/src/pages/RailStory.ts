import { MessageRail } from "@storm/design-system/components/Rail.ts"
import type { RailItem } from "@storm/design-system/components/Rail.ts"
import { StoryCase, StoryFrame, StoryMessage } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

const few: ReadonlyArray<RailItem> = [
  {
    id: "p1",
    label: "Can the queue hold an item for its taker?",
    reply: "Yes, a take turns a waiting entry into a held one."
  },
  { id: "p2", label: "Run the primitives tests", reply: "41 pass, one replay test fails on order." },
  { id: "p3", label: "Fix the replay order", reply: "" }
]

const many: ReadonlyArray<RailItem> = Array.from({ length: 48 }, (_, at) => ({
  id: `m${at}`,
  label: `Prompt ${at + 1}`,
  reply: at % 3 === 0 ? `Reply to prompt ${at + 1}` : ""
}))

const jumped = (id: string) => StoryMessage.Jumped({ id })

export const RailStory: Story = (h, model) =>
  StoryFrame(h, {
    title: "Message rail",
    children: [
      StoryCase(h, {
        title: "Three prompts, the latest current",
        children: h.div
          .class("story-rail")
          .children(MessageRail(h, { items: few, active: model.jumpedTo, onJump: jumped }))
      }),
      StoryCase(h, {
        title: "Forty-eight prompts, thinned to twenty ticks",
        children: h.div.class("story-rail").children(MessageRail(h, { items: many, active: "m20", onJump: jumped }))
      })
    ]
  })
