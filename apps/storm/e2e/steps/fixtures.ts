import { once } from "node:events"
import { createServer } from "node:net"
import { test as base } from "playwright-bdd"

const freePort = async (): Promise<number> => {
  const server = createServer().listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  server.close()
  await once(server, "close")
  if (address === null || typeof address === "string") throw new Error("the OS gave no port")
  return address.port
}

export const test = base.extend<{ devPort: number }>({
  devPort: async ({ request }, use) => {
    await use(await freePort())
    await request.dispose()
  }
})
