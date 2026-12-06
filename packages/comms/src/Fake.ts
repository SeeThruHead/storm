import * as Fake from "@storm/framework/Fake.ts"
import { NodeActor, PersonActor } from "@storm/kernel/Actor.ts"
import type { Actor } from "@storm/kernel/Actor.ts"
import { NodeName, PersonHandle, PostId, RoomId, generateId } from "@storm/kernel/Ids.ts"
import { Array, DateTime, Duration, Effect, Layer, Option, Stream, SubscriptionRef } from "effect"
import { SecureRandom } from "effect/crypto"
import { Comms } from "./Comms.ts"
import { RoomNotFound, woken } from "./Room.ts"
import type { Bridge, Hold, Post, Reaction, Room } from "./Room.ts"

type Line = {
  readonly from: string
  readonly ago: number
  readonly text: string
  readonly woke?: ReadonlyArray<string>
  readonly held?: ReadonlyArray<readonly [string, string]>
  readonly queued?: ReadonlyArray<readonly [string, string]>
  readonly reactions?: ReadonlyArray<readonly [string, number]>
  readonly edited?: boolean
}

type RoomFixture = {
  readonly slice: string
  readonly members: ReadonlyArray<string>
  readonly bridge?: Bridge
  readonly unreadFrom?: number
  readonly lines: ReadonlyArray<Line>
}

const people: Readonly<Record<string, { readonly name: string; readonly role: string }>> = {
  lena: { name: "Lena Park", role: "designer" },
  priya: { name: "Priya Raman", role: "PM" },
  tom: { name: "Tom Becker", role: "PM" },
  ana: { name: "Ana Silva", role: "PM" }
}

const rooms: ReadonlyArray<RoomFixture> = [
  {
    slice: "storm",
    members: ["storm-pm", "storm-lead", "storm-worker-1", "storm-worker-2", "storm-worker-3"],
    bridge: { channel: "#storm-design", state: "connected", note: "connected" },
    unreadFrom: 7,
    lines: [
      {
        from: "storm-lead",
        ago: 50,
        text: "storm-worker-1, ST-131 is yours: the event log as a plain SQL table, append-only, ids unique.",
        woke: ["storm-worker-1"]
      },
      { from: "storm-worker-1", ago: 49, text: "Claimed. Worktree up on sk/st-131-event-log, tests green on main." },
      {
        from: "storm-pm",
        ago: 42,
        text: "Shane wants the event log ahead of the lint fixture today. storm-worker-2 keeps ST-134 because it is half done.",
        woke: ["storm-lead", "storm-worker-2"],
        held: [["storm-worker-3", "busy on ST-140, gets it at its next stop"]]
      },
      {
        from: "lena",
        ago: 31,
        text: "Hi all. Is the slice sidebar using the new spacing tokens? I can send the token sheet."
      },
      {
        from: "storm-pm",
        ago: 30,
        text: "Not yet, that's ST-144 in the backlog. Send the sheet and I'll attach it to the sidebar PRD.",
        reactions: [["👍", 1]]
      },
      { from: "storm-worker-3", ago: 12, text: "Sidebar running on :5173. Screenshot is in the PM chat." },
      {
        from: "storm-lead",
        ago: 8,
        text: "PR 212 reviewed: replay sorts by id now. storm-worker-2, the lint failure on 213 is yours.",
        woke: ["storm-worker-2"],
        queued: [["storm-worker-1", "after PR 212"]]
      },
      { from: "storm-worker-2", ago: 6, text: "An unused import in the fixture. Fixed; try 2 is running." },
      {
        from: "lena",
        ago: 1,
        text: "The sidebar looks right. The hover colour is a touch light in dark mode.",
        reactions: [["🎨", 2]],
        edited: true
      },
      { from: "storm-pm", ago: 0, text: "Noted on ST-140 as a comment for storm-worker-3." }
    ]
  },
  {
    slice: "homelab",
    members: ["homelab-keeper", "homelab-worker"],
    lines: [
      {
        from: "homelab-keeper",
        ago: 82,
        text: "Gitea snapshot taken on Unraid. homelab-worker, start on HL-42 when you are ready."
      },
      {
        from: "homelab-worker",
        ago: 76,
        text: "On it: pinning Sonarr and Radarr to the running digests on sk/pin-media-digests."
      },
      { from: "homelab-worker", ago: 64, text: "PR 88 is open; the Renovate dry run is going." },
      { from: "homelab-keeper", ago: 60, text: "Asked Shane when the runner may restart." }
    ]
  },
  {
    slice: "media",
    members: ["media-pm", "media-encoder"],
    lines: [
      {
        from: "media-pm",
        ago: 4320,
        text: "media-encoder, three on AV1 at crf 28: Perfect Blue, Ghost in the Shell, Akira."
      },
      { from: "media-encoder", ago: 1500, text: "Ghost in the Shell done, VMAF 95.4. Akira started." },
      { from: "media-pm", ago: 780, text: "Going to sleep until the watch folder gets something new." }
    ]
  },
  {
    slice: "atlas",
    members: ["wt-checkout-retry", "wt-search-facets", "wt-flaky-e2e"],
    bridge: { channel: "#atlas-checkout", state: "reconnecting", note: "reconnecting, 1 message waiting to post" },
    unreadFrom: 3,
    lines: [
      { from: "wt-checkout-retry", ago: 33, text: "AT-311 retries once on a soft decline. PR 4471 is up for review." },
      {
        from: "ana",
        ago: 27,
        text: "Nice. Will the retry show up in the checkout dashboard?",
        woke: ["wt-checkout-retry"]
      },
      {
        from: "wt-checkout-retry",
        ago: 25,
        text: "Yes: retried charges and their outcome are a new metric in the same PR."
      },
      {
        from: "wt-flaky-e2e",
        ago: 11,
        text: "AT-320: quarantined the checkout e2e test; shard 3 timed out on PR 4480, rerunning."
      },
      {
        from: "wt-search-facets",
        ago: 0,
        text: "AT-318 is still red on facet counts for brands; reading the keyword field now."
      }
    ]
  },
  {
    slice: "beacon",
    members: ["beacon-pm", "beacon-lead", "beacon-worker"],
    bridge: { channel: "#beacon-invoicing", state: "connected", note: "connected" },
    unreadFrom: 5,
    lines: [
      {
        from: "beacon-pm",
        ago: 62,
        text: "Sprint plan: the CSV export first (BC-77), then the date filter and the email."
      },
      {
        from: "priya",
        ago: 50,
        text: "Finance wants the currency column right after the amount. Can that go into BC-77?",
        woke: ["beacon-pm"]
      },
      { from: "beacon-pm", ago: 49, text: "Yes. beacon-lead, please hold BC-77's review on that." },
      {
        from: "beacon-lead",
        ago: 47,
        text: "Holding. beacon-worker, currency next to the amount, please.",
        woke: ["beacon-worker"]
      },
      { from: "beacon-worker", ago: 12, text: "Moved. PR 1042 is updated." },
      { from: "tom", ago: 1, text: "When can support try the export on staging?" },
      {
        from: "beacon-pm",
        ago: 0,
        text: "As soon as PR 1042 merges; I'll post here when it's on staging.",
        reactions: [["🙏", 1]]
      }
    ]
  }
]

const later: { readonly slice: string; readonly line: Line } = {
  slice: "storm",
  line: {
    from: "storm-worker-3",
    ago: 0,
    text: "Hover colour darkened on ST-140. storm-pm, it's ready for another look."
  }
}

export const replyArrives = Duration.seconds(20)

export const viewer = NodeName.make("shane")

const actorOf = (from: string): Actor =>
  Option.match(Option.fromNullishOr(people[from]), {
    onNone: () => NodeActor.make({ node: NodeName.make(from) }),
    onSome: (person) => PersonActor.make({ handle: PersonHandle.make(from), ...person })
  })

const holds = (pairs: ReadonlyArray<readonly [string, string]> = []): ReadonlyArray<Hold> =>
  pairs.map(([node, reason]) => ({ node: NodeName.make(node), reason }))

const reactionsOf = (pairs: ReadonlyArray<readonly [string, number]> = []): ReadonlyArray<Reaction> =>
  pairs.map(([emoji, count]) => ({ emoji, count }))

const postOf = Effect.fnUntraced(function* (room: Room, line: Line, woke: ReadonlyArray<NodeName>) {
  const id = yield* generateId(PostId)
  const now = yield* DateTime.now

  return {
    id,
    room: room.id,
    author: actorOf(line.from),
    at: DateTime.subtract(now, { minutes: line.ago }),
    text: line.text,
    woke,
    held: holds(line.held),
    queued: holds(line.queued),
    reactions: reactionsOf(line.reactions),
    edited: line.edited ?? false
  } satisfies Post
})

const fixtureWoke = (line: Line): ReadonlyArray<NodeName> => (line.woke ?? []).map((node) => NodeName.make(node))

const roomOf = Effect.fnUntraced(function* (fixture: RoomFixture) {
  const id = yield* generateId(RoomId)
  const base: Room = {
    id,
    slice: NodeName.make(fixture.slice),
    name: fixture.slice,
    members: fixture.members.map((member) => NodeName.make(member)),
    ...(fixture.bridge ? { bridge: fixture.bridge } : {})
  }
  const posts = yield* Effect.forEach(fixture.lines, (line) => postOf(base, line, fixtureWoke(line)))
  const unread = Option.fromNullishOr(fixture.unreadFrom === undefined ? undefined : posts[fixture.unreadFrom])
  const room: Room = Option.match(unread, { onNone: () => base, onSome: (post) => ({ ...base, unreadFrom: post.id }) })

  return { room, posts }
})

const newPosts = (room: RoomId) =>
  Stream.mapAccum(
    () => 0,
    (seen: number, posts: ReadonlyArray<Post>) => {
      const inRoom = posts.filter((post) => post.room === room)

      return [inRoom.length, inRoom.slice(seen)] as const
    }
  )

export const layer = Layer.effect(
  Comms,
  Effect.gen(function* () {
    const built = yield* Effect.forEach(rooms, roomOf)
    const known = built.map(({ room }) => room)
    const posts = yield* SubscriptionRef.make<ReadonlyArray<Post>>(built.flatMap((entry) => entry.posts))

    const find = (room: RoomId) =>
      Effect.mapError(
        Effect.fromNullishOr(known.find((candidate) => candidate.id === room)),
        () => new RoomNotFound({ room, message: `There is no room ${room}.` })
      )

    const random = yield* SecureRandom.SecureRandom

    const append = Effect.fnUntraced(function* (room: Room, line: Line) {
      const post = yield* postOf(room, line, woken(line.text, room.members)).pipe(
        Effect.provideService(SecureRandom.SecureRandom, random)
      )
      yield* SubscriptionRef.update(posts, (all) => [...all, post])

      return post
    })

    const roomPosts = Effect.fn("Comms.posts")(function* (room: RoomId) {
      yield* find(room)
      const all = yield* SubscriptionRef.get(posts)

      return all.filter((post) => post.room === room)
    })

    const send = Effect.fn("Comms.send")(function* (room: RoomId, text: string) {
      const target = yield* find(room)

      return yield* append(target, { from: viewer, ago: 0, text })
    })

    const replyRoom = Array.findFirst(known, (room) => room.slice === later.slice)
    yield* Fake.play(
      Option.toArray(replyRoom).map((room) => Fake.step(replyArrives, Effect.asVoid(append(room, later.line))))
    )

    return Comms.of({
      rooms: Effect.succeed(known),
      posts: roomPosts,
      postsLive: (room) => Stream.unwrap(Effect.as(find(room), SubscriptionRef.changes(posts).pipe(newPosts(room)))),
      send
    })
  })
)
