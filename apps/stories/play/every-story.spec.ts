import { test } from "@playwright/test"
import { stories, themeNames } from "../catalog.ts"
import { expectAccessible, expectNoSidewaysScroll } from "./audit.ts"

const sizes = [
  { name: "phone", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 }
] as const

const visits = stories.flatMap((story) => themeNames.flatMap((theme) => sizes.map((size) => ({ story, theme, size }))))

visits.forEach(({ story, theme, size }) => {
  test(`${story.title}, ${theme}, ${size.name}: passes the accessibility audit and fits the screen`, async ({
    page
  }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto(`${story.path}?theme=${theme}`)
    await page.getByRole("heading", { level: 1, name: story.title }).waitFor()
    await expectAccessible(page)
    await expectNoSidewaysScroll(page)
  })
})
