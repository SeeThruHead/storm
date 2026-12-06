import { Schema } from "effect"
import { View } from "spar"
import { Content } from "@storm/design-system/content.ts"
import { ThemeStyle } from "@storm/design-system/components/ThemeStyle.tsx"

export const StoryFrame = View.make(
  "StoryFrame",
  { title: Schema.String, children: Content },
  ({ title, children }) => (
    <div class="story">
      <ThemeStyle />
      <main class="story-main">
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  )
)

export const StoryCase = View.make("StoryCase", { title: Schema.String, children: Content }, ({ title, children }) => (
  <section class="story-case" aria-label={title}>
    <h2>{title}</h2>
    <div class="story-row">{children}</div>
  </section>
))
