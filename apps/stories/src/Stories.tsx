import { Effect } from "effect"
import { Props, View, compose, withEffectProps } from "spar"
import { page } from "./Shell.ts"

const Outlet = View.make("Outlet", { page: Props.Element }, (props) => <>{props.page}</>)

export const Stories = compose(withEffectProps(() => Effect.map(page, (found) => ({ page: found }))))(Outlet)
