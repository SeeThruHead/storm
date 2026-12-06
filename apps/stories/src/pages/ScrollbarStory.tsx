import { compose, withProps } from "spar"
import { Panel, PanelBody, PanelHead, PanelSub } from "@storm/design-system/components/Panel.tsx"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

const lines = Array.from({ length: 40 }, (_, at) => `Line ${at + 1} of the transcript`).join("\n")

const wide = "A long line that runs past the edge of its box, so the sideways scrollbar shows as well. ".repeat(4)

export const ScrollbarStory = compose(withProps({}))(() => (
  <StoryFrame title="Scrollbar">
    <StoryCase title="Always visible, both directions">
      <Panel label="Transcript">
        <PanelHead title="Transcript">
          <PanelSub>40 lines</PanelSub>
        </PanelHead>
        <PanelBody>
          <pre class="story-scroll" tabIndex={0} aria-label="Transcript lines">
            {lines}
          </pre>
          <pre class="story-scroll wide" tabIndex={0} aria-label="A wide line">
            {wide}
          </pre>
        </PanelBody>
      </Panel>
    </StoryCase>
  </StoryFrame>
))
