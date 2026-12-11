import { join } from "node:path"
import type { FullConfig } from "@playwright/test"
import { timingsIn, timingsSaved, timingsWithinBudget } from "./budgets.ts"
import { sharedDataFor, sharedRemoved } from "./ownStorm.ts"

export default (config: FullConfig): void => {
  const url = config.webServer?.url ?? ""
  const port = Number(new URL(url).port)
  const folder = timingsIn(config.projects[0]?.outputDir ?? "")
  const saved = timingsSaved("the shared Storm", url, sharedDataFor(port), join(folder, "shared.json"))

  sharedRemoved(port)

  if (!saved) throw new Error("the shared Storm's timings could not be read")

  if (!timingsWithinBudget(folder)) throw new Error("the journeys' timings are over budget")
}
