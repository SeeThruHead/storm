import { join } from "node:path"
import type { FullConfig } from "@playwright/test"
import { timingsIn, timingsSaved, timingsWithinBudget } from "./budgets.ts"
import { sharedDataFor } from "./ownStorm.ts"

export default (config: FullConfig): void => {
  const url = config.webServer?.url ?? ""
  const folder = timingsIn(config.projects[0]?.outputDir ?? "")

  if (!timingsSaved("the shared Storm", url, sharedDataFor(Number(new URL(url).port)), join(folder, "shared.json")))
    throw new Error("the shared Storm's timings could not be read")

  if (!timingsWithinBudget(folder)) throw new Error("the journeys' timings are over budget")
}
