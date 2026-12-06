import { Schema } from "effect"
import { View } from "spar"
import { Content } from "@storm/design-system/content.ts"
import { ThemeStyle } from "@storm/design-system/components/ThemeStyle.tsx"
import { ThemeName } from "@storm/design-system/tokens.ts"

export const StoryParams = Schema.Struct({ theme: Schema.optional(ThemeName) })

export type StoryParams = typeof StoryParams.Type

export const StoryFrame = View.make(
  "StoryFrame",
  { title: Schema.String, theme: ThemeName, children: Content },
  ({ title, theme, children }) => (
    <div class="story" data-theme={theme}>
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
