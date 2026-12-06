import * as LoginPage from "@storm/identity/LoginPage.ts"
import { Layer } from "effect"
import * as Api from "./Api.ts"
import * as Client from "./Client.ts"
import * as Traces from "./Traces.ts"

export type Route = { readonly method: string; readonly path: string }

export const open: ReadonlyArray<Route> = [
  { method: "GET", path: "/*" },
  { method: "GET", path: LoginPage.path }
]

export const routes = (dist: string) => Layer.mergeAll(Api.routes, Traces.routes, Client.routes(dist))
