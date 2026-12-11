import { assert, describe, it } from "@effect/vitest"
import { InputWriter } from "@storm/kernel/Ids.ts"
import { Option, Schema } from "effect"
import { Verdict, judged, nobodyYet, verdict } from "./InputOrder.ts"
import type { Expected } from "./InputOrder.ts"
import { InputSeq } from "./Terminal.ts"

const writer = InputWriter.make("019ad3a0-0000-7000-8000-0000000000aa")

const Fault = Schema.Literals(["lostBefore", "lostAfter", "repeated", "lateCopy"])

const Typed = Schema.Array(
  Schema.Struct({ text: Schema.NonEmptyString, faults: Schema.Array(Fault).check(Schema.isMaxLength(4)) })
)

type Holder = { readonly expected: Expected; readonly shell: string; readonly gaps: number }

const received = (holder: Holder, seq: number, text: string): Holder => {
  const [found, expected] = judged(holder.expected, { writer, seq: InputSeq.make(seq) })

  return {
    expected,
    shell: Verdict.$is("Apply")(found) ? holder.shell + text : holder.shell,
    gaps: holder.gaps + (Verdict.$is("Gap")(found) ? 1 : 0)
  }
}

const reaching = (fault: typeof Fault.Type, seq: number): ReadonlyArray<number> => {
  if (fault === "lostBefore") return []

  if (fault === "lostAfter") return [seq]

  if (fault === "repeated") return [seq, seq]

  return seq > 0 ? [seq - 1] : []
}

const textOf = (typed: typeof Typed.Type, seq: number): string => typed[seq]?.text ?? ""

const delivered = (typed: typeof Typed.Type): Holder =>
  typed.reduce<Holder>(
    (holder, chunk, seq) =>
      [...chunk.faults.flatMap((fault) => reaching(fault, seq)), seq].reduce(
        (now, arriving) => received(now, arriving, textOf(typed, arriving)),
        holder
      ),
    { expected: nobodyYet, shell: "", gaps: 0 }
  )

const tagOf = (found: Verdict) => found._tag

describe("input order", () => {
  it.prop(
    "whatever is lost before or after the holder, repeated, or arrives late, the shell gets every byte once and in order",
    { typed: Typed },
    ({ typed }) => {
      const holder = delivered(typed)

      assert.strictEqual(holder.shell, typed.map((chunk) => chunk.text).join(""))
      assert.strictEqual(holder.gaps, 0)
    }
  )

  it.prop(
    "a known writer's chunk is applied only when it is the next one",
    { next: InputSeq, seq: InputSeq },
    ({ next, seq }) => {
      const found = verdict(Option.some(next), seq)
      const expectedTag = seq === next ? "Apply" : seq < next ? "Duplicate" : "Gap"

      assert.strictEqual(tagOf(found), expectedTag)
    }
  )

  it("a writer the holder has not seen starts wherever it is, and one past the next is refused with the next", () => {
    const [first, after] = judged(nobodyYet, { writer, seq: InputSeq.make(7) })
    const [skipped] = judged(after, { writer, seq: InputSeq.make(9) })

    assert.strictEqual(first._tag, "Apply")
    assert.deepStrictEqual(skipped, { _tag: "Gap", expected: InputSeq.make(8) })
  })
})
