import { Effect } from "effect"
import { Reactive, compose, withProps } from "spar"
import { Chip } from "@storm/design-system/components/Chip.tsx"
import { FilterChips } from "@storm/design-system/components/FilterChips.tsx"
import { kindChoices } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame, StoryParams } from "../StoryFrame.tsx"

const choices = Reactive.succeed(kindChoices)

export const ChipStory = compose(withProps(StoryParams.fields))((props) => (
  <StoryFrame title="Chips" theme={props.theme ?? "dark"}>
    <StoryCase title="Every tone">
      <Chip tone="plain">3 open</Chip>
      <Chip tone="accent">review</Chip>
      <Chip tone="done">merged</Chip>
      <Chip tone="blocked">blocked</Chip>
    </StoryCase>
    <StoryCase title="Filter chips, first choice on">
      <FilterChips label="Kind" choices={choices} current={Reactive.succeed("all")} onPick={() => Effect.void} />
    </StoryCase>
    <StoryCase title="Filter chips, a later choice on">
      <FilterChips
        label="Kind, tools"
        choices={choices}
        current={Reactive.succeed("tools")}
        onPick={() => Effect.void}
      />
    </StoryCase>
  </StoryFrame>
))
