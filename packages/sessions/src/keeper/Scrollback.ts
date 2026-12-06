import { Bytes } from "effect"

export type Scrollback = {
  readonly limit: number
  readonly bytes: Uint8Array
}

export const empty = (limit: number): Scrollback => ({ limit, bytes: new Uint8Array(0) })

export const append = (scrollback: Scrollback, chunk: Uint8Array): Scrollback => ({
  limit: scrollback.limit,
  bytes: lastBytes(Bytes.concat([scrollback.bytes, chunk]), scrollback.limit)
})

export const recent = (scrollback: Scrollback, count: number): Uint8Array => lastBytes(scrollback.bytes, count)

const lastBytes = (bytes: Uint8Array, count: number): Uint8Array =>
  bytes.length <= count ? bytes : bytes.slice(bytes.length - count)
