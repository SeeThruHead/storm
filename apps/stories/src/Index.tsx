import { Schema } from "effect"
import { Props } from "spar"
import { stories } from "../catalog.ts"
import { StoryFrame } from "./StoryFrame.tsx"

export const Index = () => (
  <StoryFrame title="Storm design system">
    <ul class="story-index">
      {stories.map((story) => (
        <li key={story.path}>
          <a href={story.path}>{story.title}</a>
        </li>
      ))}
    </ul>
  </StoryFrame>
)

export const Missing = Props.view({ path: Schema.String })(({ path }) => (
  <StoryFrame title="No such story">
    <p role="alert">There is no story at {path}.</p>
  </StoryFrame>
))
