import type { Html } from "effect/ui/html"
import { stories } from "../catalog.ts"
import { StoryFrame } from "./StoryFrame.ts"
import type { StoryMessage } from "./StoryFrame.ts"

export const Index = (h: Html.H<StoryMessage>) =>
  StoryFrame(h, {
    title: "Storm design system",
    children: h.ul
      .class("story-index")
      .children(
        stories.map((story) => h.li.key(story.path).children(h.a.attr("href", story.path).children(story.title)))
      )
  })

export const Missing = (h: Html.H<StoryMessage>, path: string) =>
  StoryFrame(h, {
    title: "No such story",
    children: h.p.attr("role", "alert").children(`There is no story at ${path}.`)
  })
