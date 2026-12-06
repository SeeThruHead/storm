import { PersonActor } from "./Actor.ts"
import { PersonHandle } from "./Ids.ts"

export const owner = PersonActor.make({ handle: PersonHandle.make("shane"), name: "Shane", role: "owner" })
