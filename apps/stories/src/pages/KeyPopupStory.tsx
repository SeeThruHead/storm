import { Effect } from "effect"
import { Reactive, compose, withProps } from "spar"
import { KeyPopup } from "@storm/design-system/components/KeyPopup.tsx"
import { ctrlAKeys } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryParams } from "../StoryFrame.tsx"

const groups = Reactive.succeed(ctrlAKeys)

export const KeyPopupStory = compose(withProps(StoryParams.fields))((props) => (
  <StoryFrame title="Key popup" theme={props.theme ?? "dark"}>
    <StoryCase title="Ctrl+A, waiting for the next key">
      <KeyPopup prefix="Ctrl+A" groups={groups} onKey={() => Effect.void} />
    </StoryCase>
  </StoryFrame>
))
