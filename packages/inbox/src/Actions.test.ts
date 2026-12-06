import { assert, layer } from "@effect/vitest"
import { client, serve } from "@storm/framework/Server.testing.ts"
import { DateTime, Effect, Layer, Stream } from "effect"
import { SecureRandom } from "effect/crypto"
import { InboxActions } from "./Actions.ts"
import * as Fake from "./Fake.ts"
import { handlers } from "./Handlers.ts"

const served = serve(InboxActions, handlers.pipe(Layer.provide(Fake.layer), Layer.provide(SecureRandom.layerWebCrypto)))

layer(served)("Inbox over HTTP", (it) => {
  it.effect("answers every action from the fake", () =>
    Effect.gen(function* () {
      const inbox = yield* client(InboxActions)
      const items = yield* inbox.ListInbox()
      const watched = yield* Stream.runCollect(Stream.take(inbox.WatchInbox(), 1))
      const item = items[0]?.id ?? (yield* Effect.die("empty inbox"))
      const now = yield* DateTime.now
      const read = yield* inbox.MarkRead({ item })
      const snoozed = yield* inbox.Snooze({ item, until: DateTime.add(now, { hours: 1 }) })
      const done = yield* inbox.MarkDone({ item })
      const reopened = yield* inbox.Reopen({ item })

      assert.deepStrictEqual(Array.from(watched), [items])
      assert.isTrue(read.read)
      assert.strictEqual(snoozed.state._tag, "Snoozed")
      assert.strictEqual(done.state._tag, "Done")
      assert.strictEqual(reopened.state._tag, "Open")
    })
  )
})
