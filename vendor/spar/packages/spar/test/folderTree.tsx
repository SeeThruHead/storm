import { Effect, pipe, Schema } from "effect"
import { Reactive, UiState } from "spar"
import type { Element, View } from "spar"

export type Folder = { readonly name: string; readonly folders: ReadonlyArray<Folder> }

export const Folder: Schema.Codec<Folder> = Schema.Struct({
  name: Schema.String,
  folders: Schema.Array(Schema.suspend((): Schema.Codec<Folder> => Folder)),
})

const nameOf = (folder: Folder): string => folder.name

const Inside = ({ rows }: { readonly rows: Element }) => <ul>{rows}</ul>

export const FolderRow: View.Mountable<{ readonly folder: Reactive.Reactive<Folder> }> = Effect.fn(
  "FolderRow",
)(
  function* ({ folder }: { readonly folder: Reactive.Reactive<Folder> }) {
    const open = yield* UiState.make("open", Schema.Boolean, false)
    const rows: Element = yield* pipe(
      Reactive.map(folder, (now) => now.folders),
      Reactive.mapBy(nameOf, FolderRow, (inner) => ({ folder: inner })),
    )

    return {
      open,
      name: Reactive.map(folder, nameOf),
      empty: Reactive.map(folder, (now) => now.folders.length === 0),
      onToggle: UiState.update(open, (shown) => !shown),
      inside: yield* pipe(open, Reactive.when(Inside, { rows })),
    }
  },
  Effect.map((props) => (
    <li>
      <button
        type="button"
        aria-expanded={props.open}
        disabled={props.empty}
        onClick={props.onToggle}
      >
        {props.name}
      </button>
      {props.inside}
    </li>
  )),
)

export const FolderTree = ({ root }: { readonly root: Folder }) => (
  <ul aria-label="Folders">
    <FolderRow folder={Reactive.succeed(root)} />
  </ul>
)
