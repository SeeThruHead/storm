import { BunRuntime, BunServices } from "@effect/platform-bun"
import * as Figures from "@storm/framework/Figures.ts"
import { PerformanceActions } from "@storm/framework/PerformanceActions.ts"
import * as Server from "@storm/framework/Server.ts"
import { Console, Effect, FileSystem, Option, Path, Redacted, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { FetchHttpClient } from "effect/http"

class OverBudget extends Schema.TaggedError<OverBudget, { readonly brand: unique symbol }>()("OverBudget", {
  over: Schema.Int
}) {}

const Saved = Schema.fromJsonString(
  Schema.Struct({
    storm: Schema.String,
    samples: Schema.Array(Figures.Sample),
    inFlight: Schema.optionalKey(Schema.Array(Figures.Sample))
  })
)

type Saved = typeof Saved.Type

const encodeSaved = Schema.encodeEffect(Saved)

const decodeSaved = Schema.decodeEffect(Saved)

const saved = Effect.fn("TimingBudgets.saved")(function* (storm: string, url: string, tokenFile: string, out: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const token = Redacted.make((yield* fs.readFileString(tokenFile)).trim())
  const client = yield* Server.client(PerformanceActions, new URL(Server.path, url).href, Option.some(token))
  const page = yield* client.PerformanceSamples({ from: 0 })

  yield* fs.makeDirectory(path.dirname(out), { recursive: true })
  const contents = yield* encodeSaved({ storm, samples: page.samples, inFlight: page.inFlight ?? [] })
  yield* fs.writeFileString(out, contents)
})

const savedIn = Effect.fn("TimingBudgets.savedIn")(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const names = (yield* fs.readDirectory(folder)).filter((name) => name.endsWith(".json")).toSorted()

  return yield* Effect.forEach(names, (name) => Effect.flatMap(fs.readFileString(path.join(folder, name)), decodeSaved))
})

const everySample = (run: Saved): ReadonlyArray<Figures.Sample> => [...run.samples, ...(run.inFlight ?? [])]

const stormLine = (run: Saved): string =>
  `  ${run.storm}: ${run.samples.length} samples, ${run.inFlight?.length ?? 0} still in flight when it stopped`

const unjudgedLine = (unjudged: ReadonlyArray<Figures.Figure>): string =>
  `${unjudged.length} timings below ${Figures.fewestToJudge} samples, not judged: ${unjudged.map((figure) => `${figure.kind} ${figure.name} (${figure.count})`).join(", ")}`

const judged = Effect.fn("TimingBudgets.judged")(function* (folder: string) {
  const runs = yield* savedIn(folder)
  const figures = Figures.pooled(runs.flatMap(everySample))
  const over = Figures.overBudget(figures)
  const unjudged = figures.filter((figure) => Figures.verdictOf(figure) === "too few to judge")

  yield* Console.log(`timings pooled from ${runs.length} Storms`)
  yield* Effect.forEach(runs, (run) => Console.log(stormLine(run)), { discard: true })
  yield* Effect.forEach(figures, (figure) => Console.log(`  ${Figures.reportLine(figure)}`), { discard: true })
  yield* Console.log(unjudgedLine(unjudged))
  yield* Console.log(`${figures.length} timings measured, ${over.length} over budget`)

  if (over.length > 0) return yield* new OverBudget({ over: over.length })
})

const save = Command.make(
  "save",
  {
    url: Argument.String("url").pipe(Argument.withDescription("the Storm to read, such as http://127.0.0.1:4320/")),
    tokenFile: Flag.String("token-file").pipe(Flag.withDescription("a file holding a token Storm accepts")),
    out: Flag.String("out").pipe(Flag.withDescription("the file to write this Storm's samples to")),
    storm: Flag.String("storm").pipe(
      Flag.withDescription("the name to print for this Storm"),
      Flag.withDefault("Storm")
    )
  },
  ({ url, tokenFile, out, storm }) =>
    saved(storm, url, tokenFile, out).pipe(Effect.scoped, Effect.provide(FetchHttpClient.layer))
)

const judge = Command.make(
  "judge",
  { folder: Argument.String("folder").pipe(Argument.withDescription("the folder of saved samples to pool")) },
  ({ folder }) =>
    judged(folder).pipe(
      Effect.catchTag("OverBudget", (error) =>
        Console.error(`timing-budgets: ${error.over} timing(s) over budget`).pipe(
          Effect.andThen(Effect.sync(() => process.exit(1)))
        )
      )
    )
)

const command = Command.make("timing-budgets").pipe(Command.withSubcommands([save, judge]))

BunRuntime.runMain(Command.run(command, { version: "1" }).pipe(Effect.provide(BunServices.layer)))
