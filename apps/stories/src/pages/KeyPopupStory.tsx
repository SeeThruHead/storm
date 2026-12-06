import { Effect } from "effect"
import { KeyPopup } from "@storm/design-system/components/KeyPopup.tsx"
import { ctrlAKeys } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

const groups = ctrlAKeys

export const KeyPopupStory = () => (
  <StoryFrame title="Key popup">
    <StoryCase title="Ctrl+A, waiting for the next key">
      <KeyPopup prefix="Ctrl+A" groups={groups} onKey={() => Effect.void} />
    </StoryCase>
  </StoryFrame>
)
