import { Schema } from "effect"
import { For, Reactive, View } from "spar"
import { stories } from "../catalog.ts"
import { StoryFrame } from "./StoryFrame.tsx"

const listed = Reactive.succeed(stories)

export const Index = View.make("Index", {}, () => (
  <StoryFrame title="Storm design system" theme="dark">
    <ul class="story-index">
      <For each={listed} by={(story) => story.path}>
        {(story) => (
          <li>
            <a href={Reactive.map(story, (now) => now.path)}>{Reactive.map(story, (now) => now.title)}</a>
          </li>
        )}
      </For>
    </ul>
  </StoryFrame>
))

export const Missing = View.make("Missing", { path: Schema.String }, ({ path }) => (
  <StoryFrame title="No such story" theme="dark">
    <p role="alert">There is no story at {path}.</p>
  </StoryFrame>
))
