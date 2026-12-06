import { Reactive, compose, withHandlers } from "spar"
import { SlicesSidebar } from "../../components/SlicesSidebar.tsx"
import { placeholderSlices } from "../../slices.ts"

export const HomePage = compose(withHandlers(() => ({ slices: Reactive.succeed(placeholderSlices) })))((props) => (
  <div class="shell">
    <SlicesSidebar slices={props.slices} />
    <main aria-label="Storm">
      <h1>Storm</h1>
    </main>
  </div>
))
