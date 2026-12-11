import { AgentState, StatusDot } from "@storm/design-system/components/Status.ts"
import { StoryCase, StoryFrame } from "../StoryFrame.ts"
import type { Story } from "../StoryFrame.ts"

export const StatusDotStory: Story = (h) =>
  StoryFrame(h, {
    title: "Status dot",
    children: AgentState.literals.map((state) => StoryCase(h, { title: state, children: StatusDot(h, { state }) }))
  })
