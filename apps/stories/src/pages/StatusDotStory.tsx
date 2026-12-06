import { AgentState, StatusDot } from "@storm/design-system/components/Status.tsx"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

export const StatusDotStory = () => (
  <StoryFrame title="Status dot">
    {AgentState.literals.map((state) => (
      <StoryCase key={state} title={state}>
        <StatusDot state={state} />
      </StoryCase>
    ))}
  </StoryFrame>
)
