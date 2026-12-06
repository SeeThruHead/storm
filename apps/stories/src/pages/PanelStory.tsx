import { View } from "spar"
import { Panel, PanelBody, PanelHead, PanelSub, PanelTools } from "@storm/design-system/components/Panel.tsx"
import { StoryCase, StoryFrame, StoryParams } from "../StoryFrame.tsx"

export const PanelStory = View.make("PanelStory", StoryParams.fields, ({ theme }) => (
  <StoryFrame title="Panel" theme={theme ?? "dark"}>
    <StoryCase title="With a header, a note and tools">
      <Panel label="Board">
        <PanelHead title="Board">
          <PanelSub>Storm, 3 open</PanelSub>
          <PanelTools>
            <button type="button" class="btn">
              New ticket
            </button>
          </PanelTools>
        </PanelHead>
        <PanelBody>
          <p>Tickets for the slice show here.</p>
        </PanelBody>
      </Panel>
    </StoryCase>
    <StoryCase title="Header only">
      <Panel label="Timeline">
        <PanelHead title="Timeline">
          <PanelSub>Everything that happened today</PanelSub>
        </PanelHead>
        <PanelBody>
          <p>Nothing yet.</p>
        </PanelBody>
      </Panel>
    </StoryCase>
  </StoryFrame>
))
