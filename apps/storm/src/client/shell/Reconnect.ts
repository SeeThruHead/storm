import { Schedule } from "effect"

export const reconnecting = Schedule.min([Schedule.exponential("50 millis", 2), Schedule.spaced("2 seconds")])
