import { Rpc, RpcGroup } from "effect/rpc"
import { Tool, Toolkit } from "effect/ai"
import { HttpApiGroup } from "effect/http-api"
export const Ping = Rpc.make("Ping")
export const PingApi = RpcGroup.make(Ping)
export const PingTool = Tool.make("Ping")
export const PingTools = Toolkit.make(PingTool)
export const PingHttp = HttpApiGroup.make("ping")
export const middleware = Ping.middleware
