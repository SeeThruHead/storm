import { once } from "node:events"
import { createServer } from "node:net"
import type { WebSocketRoute } from "@playwright/test"
import { test as base } from "playwright-bdd"
import { type FreshStorm, type OwnStorm, freshStorm, ownStorm } from "../ownStorm.ts"

type Line = { readonly cut: () => Promise<void> }

const freePort = async (): Promise<number> => {
  const server = createServer().listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  server.close()
  await once(server, "close")
  if (address === null || typeof address === "string") throw new Error("the OS gave no port")
  return address.port
}

export const test = base.extend<{ devPort: number; fresh: FreshStorm; line: Line; own: OwnStorm }>({
  fresh: async ({ request }, use) => {
    const storm = await freshStorm(request, await freePort())
    await use(storm)
    await storm.stop()
    await request.dispose()
  },
  own: async ({ request }, use) => {
    const storm = await ownStorm(request, await freePort(), "held")
    await use(storm)
    await storm.stop()
    await request.dispose()
  },
  devPort: async ({ request }, use) => {
    await use(await freePort())
    await request.dispose()
  },
  line: async ({ page }, use) => {
    const open = new Set<WebSocketRoute>()
    await page.routeWebSocket(/\/rpc\/ws$/, (socket) => {
      socket.connectToServer()
      open.add(socket)
      socket.onClose(() => open.delete(socket))
    })
    await use({
      cut: async () => {
        await Promise.all([...open].map((socket) => socket.close({ code: 1006, reason: "the line was cut" })))
      }
    })
  }
})
