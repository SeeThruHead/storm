import { Effect } from "effect"
import { Chip } from "@storm/design-system/components/Chip.tsx"
import { FilterChips } from "@storm/design-system/components/FilterChips.tsx"
import { kindChoices } from "@storm/design-system/samples.ts"
import { StoryCase, StoryFrame } from "../StoryFrame.tsx"

const choices = kindChoices

export const ChipStory = () => (
  <StoryFrame title="Chips">
    <StoryCase title="Every tone">
      <Chip tone="plain">3 open</Chip>
      <Chip tone="accent">review</Chip>
      <Chip tone="done">merged</Chip>
      <Chip tone="blocked">blocked</Chip>
    </StoryCase>
    <StoryCase title="Filter chips, first choice on">
      <FilterChips label="Kind" choices={choices} current="all" onPick={() => Effect.void} />
    </StoryCase>
    <StoryCase title="Filter chips, a later choice on">
      <FilterChips label="Kind, tools" choices={choices} current="tools" onPick={() => Effect.void} />
    </StoryCase>
  </StoryFrame>
)
