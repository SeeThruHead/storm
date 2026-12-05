import { Rpc, RpcGroup } from "effect/rpc"
import { SqlClient } from "effect/sql"
export const Ping = Rpc.make("Ping")
export const PingApi = RpcGroup.make(Ping)
export { SqlClient }
