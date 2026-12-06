import type { Page } from "@playwright/test"

const isShared = (page: Page, baseURL: string | undefined): boolean =>
  baseURL !== undefined && new URL(page.url()).origin === new URL(baseURL).origin

export const refusedOnSharedStorm = (page: Page, baseURL: string | undefined): void => {
  if (!isShared(page, baseURL)) return
  throw new Error(
    "This step starts a terminal, and a page on the shared Storm shows every terminal Shane has running, so journeys running beside this one would see its pane and it theirs. Run the scenario on a Storm of its own: 'Given a Storm of its own is running' and 'When I open my own Storm'."
  )
}
