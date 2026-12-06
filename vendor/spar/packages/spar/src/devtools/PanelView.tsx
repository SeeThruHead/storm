import { Schema } from "effect"
import * as Events from "../render/Events.ts"
import * as Reactive from "../render/Reactive.ts"
import * as UiState from "../UiState.ts"
import type { Action, Handler } from "../render/build/action.ts"
import type { Element } from "../render/build/element.ts"

export const MomentView = ({
  seq,
  kind,
  summary,
  trace,
  current,
  scrubbed,
  onJump,
  onTrace,
}: {
  readonly seq: string
  readonly kind: Reactive.Reactive<string>
  readonly summary: Reactive.Reactive<string>
  readonly trace: Reactive.Reactive<string>
  readonly current: Reactive.Reactive<boolean>
  readonly scrubbed: Reactive.Reactive<boolean>
  readonly onJump: Action
  readonly onTrace: Action
}) => (
  <li
    aria-current={current}
    data-scrubbed={Reactive.map(scrubbed, (now) => (now ? "yes" : "no"))}
    data-kind={kind}
    data-moment=""
    onClick={[onJump, onTrace]}
  >
    <span data-seq="">{seq}</span>
    <span data-what="">
      <i data-dot="" /> <span data-kind-name="">{kind}</span> <code>{summary}</code>
    </span>
    <span data-actions="">
      <button
        aria-label={`Jump to ${seq}`}
        title="Show the app as it was here"
        onClick={Events.stop(onJump)}
      >
        ⟲
      </button>
      <button
        aria-label={`Trace ${seq}`}
        title="Show this event's trace"
        onClick={Events.stop(onTrace)}
        hidden={Reactive.map(trace, (id) => id === "")}
      >
        ≋
      </button>
    </span>
    <small aria-label={`Trace of ${seq}`} data-trace-id="">
      {trace}
    </small>
  </li>
)

export const BarView = ({
  name,
  where,
  took,
  failed,
  indent,
  left,
  width,
  note,
  waitedFrom,
  waited,
  onSelect,
}: {
  readonly name: Reactive.Reactive<string>
  readonly where: Reactive.Reactive<string>
  readonly took: Reactive.Reactive<string>
  readonly failed: Reactive.Reactive<boolean>
  readonly indent: Reactive.Reactive<string>
  readonly left: Reactive.Reactive<string>
  readonly width: Reactive.Reactive<string>
  readonly note: Reactive.Reactive<string>
  readonly waitedFrom: Reactive.Reactive<string>
  readonly waited: Reactive.Reactive<string>
  readonly onSelect: Action
}) => (
  <li
    data-where={where}
    data-failed={Reactive.map(failed, (bad) => (bad ? "yes" : "no"))}
    data-bar=""
    onClick={onSelect}
  >
    <span data-span-name="" style={{ paddingLeft: indent }}>
      <i data-dot="" /> <strong>{name}</strong> <small data-note="">{note}</small>
    </span>
    <span data-track="">
      <span data-waited={waited} data-wait="" style={{ left: waitedFrom, width: waited }} />
      <span data-fill="" style={{ left, width }} />
    </span>
    <span data-took="">{took}</span>
    <span data-status="">
      <small data-side="">{where}</small>{" "}
      <small data-bad="" hidden={Reactive.map(failed, (bad) => !bad)}>
        failed
      </small>
    </span>
  </li>
)

const LensView = ({
  name,
  label,
  lens,
  onLens,
}: {
  readonly name: string
  readonly label: string
  readonly lens: Reactive.Reactive<string>
  readonly onLens: (given: string) => Action
}) => (
  <button onClick={() => onLens(name)} aria-pressed={Reactive.map(lens, (now) => now === name)}>
    {label}
  </button>
)

export const TraceView = ({
  traceId,
  summary,
  chains,
  bars,
  lens,
  onRefresh,
  onLens,
}: {
  readonly traceId: Reactive.Reactive<string>
  readonly summary: Reactive.Reactive<string>
  readonly chains: Reactive.Reactive<string>
  readonly bars: Element
  readonly lens: Reactive.Reactive<string>
  readonly onRefresh: Action
  readonly onLens: (given: string) => Action
}) => (
  <section aria-label="Trace">
    <h2>Trace</h2>
    <p>
      <output aria-label="Trace shown">{summary}</output> <small>{traceId}</small>{" "}
      <button onClick={onRefresh}>Refresh trace</button>
    </p>
    <p aria-label="Lens">
      <LensView name="all" label="Everything" lens={lens} onLens={onLens} />{" "}
      <LensView name="rendering" label="Rendering" lens={lens} onLens={onLens} />{" "}
      <LensView name="data" label="Data" lens={lens} onLens={onLens} />{" "}
      <LensView name="stores" label="Stores" lens={lens} onLens={onLens} />{" "}
      <LensView name="backend" label="Backend" lens={lens} onLens={onLens} />
    </p>
    <pre
      aria-label="Chains of requests"
      hidden={Reactive.map(chains, (text) => text === "")}
      data-chains=""
    >
      {chains}
    </pre>
    <ol aria-label="Spans" data-spans="">
      {bars}
    </ol>
  </section>
)

export const Tick = Schema.Struct({
  seq: Schema.Int,
  kind: Schema.String,
  at: Schema.String,
})

export const LaneView = ({
  slot,
  ticks,
}: {
  readonly slot: string
  readonly ticks: Reactive.Reactive<string>
}) => (
  <li data-lane="">
    <span data-lane-name="">{slot}</span>
    <span data-lane-track="" style={{ background: ticks }} />
  </li>
)

export const LanesView = ({
  shown,
  lanes,
  marker,
  scrubAt,
  scrubbing,
  onScrub,
  onStart,
  onLetGo,
}: {
  readonly shown: Reactive.Reactive<boolean>
  readonly lanes: Element
  readonly marker: Reactive.Reactive<string>
  readonly scrubAt: Reactive.Reactive<string>
  readonly scrubbing: Reactive.Reactive<boolean>
  readonly onScrub: Handler<
    HTMLElementEventMap["pointermove"] & { readonly currentTarget: HTMLElementTagNameMap["div"] }
  >
  readonly onStart: Handler<
    HTMLElementEventMap["pointerdown"] & { readonly currentTarget: HTMLElementTagNameMap["div"] }
  >
  readonly onLetGo: Handler<
    HTMLElementEventMap["pointerup"] & { readonly currentTarget: HTMLElementTagNameMap["div"] }
  >
}) => (
  <section aria-label="Lanes" data-area="lanes" hidden={Reactive.map(shown, (now) => !now)}>
    <div
      data-lanes-surface=""
      onPointermove={onScrub}
      onPointerdown={onStart}
      onPointerup={onLetGo}
    >
      <ul>{lanes}</ul>
      <i data-marker="" style={{ left: marker }} />
      <i
        data-scrubber=""
        hidden={Reactive.map(scrubbing, (now) => !now)}
        style={{ left: scrubAt }}
      />
    </div>
  </section>
)

export const ChainLinkView = ({
  seq,
  kind,
  summary,
  here,
  onJump,
}: {
  readonly seq: string
  readonly kind: Reactive.Reactive<string>
  readonly summary: Reactive.Reactive<string>
  readonly here: Reactive.Reactive<boolean>
  readonly onJump: Action
}) => (
  <li aria-current={here} data-kind={kind}>
    <button type="button" title="Show the app as it was here" onClick={onJump}>
      <span data-seq="">{seq}</span> <span data-kind-name="">{kind}</span> <code>{summary}</code>
    </button>
  </li>
)

export const EventView = ({
  heading,
  kind,
  detail,
  traceId,
  spanId,
  changes,
  chain,
  chainSaid,
}: {
  readonly heading: Reactive.Reactive<string>
  readonly kind: Reactive.Reactive<string>
  readonly detail: Reactive.Reactive<string>
  readonly traceId: Reactive.Reactive<string>
  readonly spanId: Reactive.Reactive<string>
  readonly changes: Reactive.Reactive<string>
  readonly chain: Element
  readonly chainSaid: Reactive.Reactive<string>
}) => (
  <section aria-label="Event">
    <h2>{heading}</h2>
    <h3>Cause and effect</h3>
    <p>{chainSaid}</p>
    <ol aria-label="Cause and effect" data-chain="">
      {chain}
    </ol>
    <table aria-label="About the event">
      <tbody>
        <tr>
          <th scope="row">kind</th>
          <td>{kind}</td>
        </tr>
        <tr>
          <th scope="row">trace</th>
          <td>{traceId}</td>
        </tr>
        <tr>
          <th scope="row">span</th>
          <td>{spanId}</td>
        </tr>
      </tbody>
    </table>
    <h3>What it changed</h3>
    <pre aria-label="What the event changed">{changes}</pre>
    <h3>What it carried</h3>
    <pre aria-label="What the event carried">{detail}</pre>
  </section>
)

export const BranchView = ({
  name,
  detail,
  current,
  onSwitch,
}: {
  readonly name: Reactive.Reactive<string>
  readonly detail: Reactive.Reactive<string>
  readonly current: Reactive.Reactive<boolean>
  readonly onSwitch: Action
}) => (
  <li data-current={current}>
    <button onClick={onSwitch} aria-pressed={current} title={detail}>
      {name}
    </button>
  </li>
)

export const TravelView = ({
  position,
  live,
  branches,
  onBack,
  onForward,
  onLive,
  onFork,
}: {
  readonly position: Reactive.Reactive<string>
  readonly live: Reactive.Reactive<boolean>
  readonly branches: Element
  readonly onBack: Action
  readonly onForward: Action
  readonly onLive: Action
  readonly onFork: Action
}) => (
  <div role="group" aria-label="Time travel" data-travel="">
    <button onClick={onBack} title="Step to the event before (Alt+Shift+←)">
      Earlier
    </button>
    <output
      aria-label="Timeline position"
      data-live={Reactive.map(live, (now) => (now ? "yes" : "no"))}
    >
      {position}
    </output>
    <button onClick={onForward} title="Step to the event after (Alt+Shift+→)">
      Later
    </button>
    <button
      onClick={onLive}
      disabled={live}
      title="Leave the past and follow what happens now (Alt+Shift+End)"
    >
      Back to now
    </button>
    <button onClick={onFork} title="Start a branch from the event you are looking at">
      Fork from here
    </button>
    <ul aria-label="Branches" data-branches="">
      {branches}
    </ul>
  </div>
)

export const TimelineView = ({ moments }: { readonly moments: Element }) => (
  <section aria-label="Everything that happened">
    <h2>Everything that happened</h2>
    <ol>{moments}</ol>
  </section>
)

const veil = {
  position: "fixed",
  inset: "0",
  zIndex: "2147482000",
  cursor: "crosshair",
  background: "rgba(29, 78, 216, 0.04)",
}

export const VeilView = ({
  onMove,
  onPick,
}: {
  readonly onMove: Handler<HTMLElementEventMap["pointermove"]>
  readonly onPick: Handler<HTMLElementEventMap["click"]>
}) => (
  <div
    role="button"
    tabIndex={0}
    aria-label="Pick a component on the page"
    style={veil}
    onPointermove={onMove}
    onClick={onPick}
  />
)

export const OutlineView = ({
  name,
  left,
  top,
  width,
  height,
}: {
  readonly name: Reactive.Reactive<string>
  readonly left: Reactive.Reactive<string>
  readonly top: Reactive.Reactive<string>
  readonly width: Reactive.Reactive<string>
  readonly height: Reactive.Reactive<string>
}) => (
  <div
    aria-label="Highlighted component"
    style={{
      position: "absolute",
      left,
      top,
      width,
      height,
      zIndex: "2147482500",
      boxSizing: "border-box",
      pointerEvents: "none",
      border: "2px solid #1d4ed8",
      borderRadius: "4px",
      background: "rgba(29, 78, 216, 0.10)",
    }}
  >
    <span
      style={{
        position: "absolute",
        left: "0",
        top: "0",
        padding: "1px 6px",
        borderRadius: "2px 0 4px 0",
        background: "#1d4ed8",
        color: "#ffffff",
        font: "600 11px/1.5 system-ui, sans-serif",
        whiteSpace: "nowrap",
      }}
    >
      {name}
    </span>
  </div>
)

const cell = { padding: "2px 10px 2px 0", verticalAlign: "top", textAlign: "left" }

export const FactView = ({
  name,
  value,
  from,
}: {
  readonly name: Reactive.Reactive<string>
  readonly value: Reactive.Reactive<string>
  readonly from: Reactive.Reactive<string>
}) => (
  <tr>
    <th scope="row" style={{ ...cell, fontWeight: "600", whiteSpace: "nowrap" }}>
      {name}
    </th>
    <td style={cell}>
      <code>{value}</code> <small>{from}</small>
    </td>
  </tr>
)

export const ChangeView = ({
  what,
  from,
  to,
  when,
}: {
  readonly what: Reactive.Reactive<string>
  readonly from: Reactive.Reactive<string>
  readonly to: Reactive.Reactive<string>
  readonly when: Reactive.Reactive<string>
}) => (
  <li>
    <strong>{what}</strong> <code>{from}</code> became <code>{to}</code> <small>{when}</small>
  </li>
)

export const InspectorView = ({
  picking,
  name,
  place,
  services,
  recovers,
  props,
  state,
  changes,
  veil: over,
  outline,
  onPick,
}: {
  readonly picking: Reactive.Reactive<boolean>
  readonly name: Reactive.Reactive<string>
  readonly place: Reactive.Reactive<string>
  readonly services: Reactive.Reactive<string>
  readonly recovers: Reactive.Reactive<string>
  readonly props: Element
  readonly state: Element
  readonly changes: Element
  readonly veil: Element
  readonly outline: Element
  readonly onPick: Action
}) => (
  <section aria-label="Component inspector">
    <h2>Inspector</h2>
    <p>
      <button aria-pressed={picking} onClick={onPick}>
        Pick a component
      </button>{" "}
      <output aria-label="Picked component">{name}</output>
    </p>
    <p>
      <small aria-label="Where it is">{place}</small>
    </p>
    <h3>Props</h3>
    <table aria-label="Props">
      <tbody>{props}</tbody>
    </table>
    <h3>UI state</h3>
    <table aria-label="UI state">
      <tbody>{state}</tbody>
    </table>
    <h3>Services</h3>
    <p aria-label="Services">{services}</p>
    <h3>Failures it recovers from</h3>
    <p aria-label="Failures it recovers from">{recovers}</p>
    <h3>What changed</h3>
    <ol aria-label="What changed">{changes}</ol>
    {over}
    {outline}
  </section>
)

const look = [
  "[data-spar-devtools] * { box-sizing: border-box }",
  "[data-spar-devtools-sheet] { position: fixed; inset: 0 0 0 auto; width: clamp(760px, 62vw, 1400px); container-type: inline-size; background: #121418; color: #d6d9e0; border-left: 1px solid #262a33; box-shadow: -12px 0 40px rgba(0, 0, 0, 0.35); overflow: hidden; font: 12.5px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif }",
  "[data-spar-devtools-frame] { display: grid; height: 100%; grid-template: 'bar bar' 36px 'lanes lanes' auto 'events trace' minmax(0, 1fr) 'events detail' minmax(0, 32%) / minmax(0, 42%) minmax(0, 1fr) }",
  "@container (min-width: 1150px) { [data-spar-devtools-frame] { grid-template: 'bar bar bar' 36px 'lanes lanes lanes' auto 'events trace detail' minmax(0, 1fr) / 410px minmax(0, 1fr) 340px } }",
  "[data-grow] { flex: 1 }",
  "[data-travel] { display: flex; align-items: center; gap: 4px; min-width: 0 }",
  "[data-travel] output { min-width: 64px; padding: 2px 8px; border-radius: 4px; text-align: center; font-variant-numeric: tabular-nums; background: #2a2210; color: #f5c46b }",
  "[data-travel] output[data-live=yes] { background: #10261a; color: #6fd39a }",
  "[data-travel] button:disabled { opacity: 1; color: #6b7280; border-color: #262a33; cursor: default }",
  "[data-branches] { display: flex; gap: 4px; margin: 0 0 0 8px; padding: 0 0 0 8px; list-style: none; border-left: 1px solid #262a33; overflow-x: auto }",
  "[data-branches]:not(:has(li + li)) { display: none }",
  "[data-tabs] { position: sticky; top: 0; z-index: 2; display: flex; gap: 4px; padding: 6px 10px; background: #15181d; border-bottom: 1px solid #262a33 }",
  "[data-tab][hidden] { display: none }",
  "[data-area=lanes] { grid-area: lanes; max-height: 190px; overflow: auto; border-bottom: 1px solid #262a33; border-right: 0; background: #101216; padding: 0 }",
  "[data-area=lanes][hidden] { display: none }",
  "[data-lanes-surface] { position: relative; cursor: ew-resize; user-select: none; touch-action: none }",
  "[data-lane] { display: grid; grid-template-columns: 180px minmax(0, 1fr); height: 18px; border-bottom: 1px solid #191c22 }",
  "[data-lane-name] { padding: 0 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #8a91a0; font: 11px/18px ui-monospace, Menlo, monospace }",
  "[data-lane-track] { position: relative; margin-right: 12px; background-repeat: no-repeat }",
  "[data-tick] { position: absolute; top: 4px; width: 6px; height: 10px; margin-left: -3px; border-radius: 2px; background: #6ea8fe }",
  "[data-tick][data-kind=ui] { background: #c39bff } [data-tick][data-kind=asked] { background: #e6a8d7 } [data-tick][data-kind=route] { background: #f0b45a } [data-tick][data-kind=data] { background: #4fd1c5 } [data-tick][data-kind=call] { background: #8bd17c } [data-tick][data-kind=noticed], [data-tick][data-kind=refused] { background: #ff8a94 }",
  "[data-marker], [data-scrubber] { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; pointer-events: none }",
  "[data-marker] { background: #ffffff; opacity: 0.85 } [data-scrubber] { background: #f0b45a }",
  "[data-moment][data-scrubbed=yes] { background: #3a2e17; color: #fff }",
  "[data-chain] { margin: 0 12px; padding: 0 0 0 14px; border-left: 2px solid #262a33; list-style: none }",
  "[data-chain] li { margin: 2px 0 }",
  "[data-chain] button { display: block; width: 100%; padding: 3px 8px; border-radius: 4px; border-color: transparent; background: none; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }",
  "[data-chain] li[aria-current=true] button { border-color: #6ea8fe; background: #1b2a44; color: #fff }",
  "[data-spar-devtools-sheet][hidden] { display: none }",
  "html:has([data-spar-devtools-sheet]:not([hidden])) body { margin-inline-end: clamp(760px, 62vw, 1400px) }",
  "@media (max-width: 1000px) { [data-spar-devtools-sheet] { inset: auto 0 0 0; width: 100%; height: 60vh; border-left: 0; border-top: 1px solid #262a33 } html:has([data-spar-devtools-sheet]:not([hidden])) body { margin-inline-end: 0; margin-block-end: 60vh } }",
  "[data-area] { min-height: 0; overflow: auto; border-right: 1px solid #262a33 }",
  "[data-area=detail] { border-right: 0 }",
  "[data-area=bar] { grid-area: bar; display: flex; align-items: center; gap: 10px; padding: 0 12px; border-bottom: 1px solid #262a33; background: #15181d; overflow: hidden }",
  "[data-area=bar] strong { color: #f1f3f6 }",
  "[data-area=events] { grid-area: events } [data-area=trace] { grid-area: trace } [data-area=detail] { grid-area: detail }",
  "[data-spar-devtools] h2 { position: sticky; top: 0; z-index: 1; margin: 0; padding: 8px 12px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: #8a91a0; background: #121418; border-bottom: 1px solid #262a33 }",
  "[data-spar-devtools] h3 { margin: 12px 12px 4px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: #6b7280 }",
  "[data-spar-devtools] p { margin: 6px 12px }",
  "[data-spar-devtools] small { color: #8a91a0 }",
  "[data-spar-devtools] button { font: inherit; font-size: 11.5px; padding: 2px 9px; border-radius: 999px; border: 1px solid #2c313b; background: #171a20; color: #c7cbd4; cursor: pointer }",
  "[data-spar-devtools] button:hover { border-color: #3d4452; color: #fff }",
  "[data-spar-devtools] button[aria-pressed=true] { border-color: #6ea8fe; background: #1b2a44; color: #fff }",
  "[data-spar-devtools] code, [data-spar-devtools] pre, [data-spar-devtools] textarea, [data-spar-devtools] output { font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace }",
  "[data-spar-devtools] pre { margin: 6px 12px; padding: 8px 10px; max-height: 220px; overflow: auto; background: #0e1014; border: 1px solid #262a33; border-radius: 6px; color: #d6d9e0 }",
  "[data-spar-devtools] textarea { width: calc(100% - 24px); margin: 4px 12px; background: #0e1014; color: #d6d9e0; border: 1px solid #262a33; border-radius: 6px }",
  "[data-spar-devtools] table { border-collapse: collapse; width: 100% }",
  "[data-spar-devtools] th, [data-spar-devtools] td { padding: 3px 12px; text-align: left; vertical-align: top; font: 12px/1.5 ui-monospace, Menlo, monospace }",
  "[data-spar-devtools] th { color: #8a91a0; font-weight: 400; white-space: nowrap }",
  "[data-spar-devtools] ol, [data-spar-devtools] ul { list-style: none; margin: 0; padding: 0 }",
  "[data-moment] { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 2px 10px; border-bottom: 1px solid #191c22; font: 12px/1.6 ui-monospace, Menlo, monospace }",
  "[data-moment]:hover { background: #171b22 }",
  "[data-moment][aria-current=true] { background: #1b2a44; color: #fff }",
  "[data-seq] { color: #5d6472; text-align: right }",
  "[data-what] { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }",
  "[data-what] code { color: #d6d9e0 } [data-kind-name] { color: #8a91a0 }",
  "[data-dot] { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #6ea8fe; vertical-align: 1px }",
  "[data-kind=ui] [data-dot] { background: #c39bff } [data-kind=asked] [data-dot] { background: #e6a8d7 } [data-kind=route] [data-dot] { background: #f0b45a } [data-kind=data] [data-dot] { background: #4fd1c5 } [data-kind=call] [data-dot] { background: #8bd17c } [data-kind=refused] [data-dot], [data-kind=noticed] [data-dot] { background: #ff8a94 } [data-kind=waited] [data-dot] { background: #f0b45a }",
  "[data-moment] { cursor: pointer }",
  "[data-actions] { display: flex; gap: 2px; opacity: 0 } [data-moment]:hover [data-actions], [data-moment][aria-current=true] [data-actions] { opacity: 1 }",
  "[data-actions] button { width: 22px; height: 20px; padding: 0; border-radius: 4px; line-height: 18px; text-align: center }",
  "[data-trace-id] { display: none }",
  "[data-bar] { display: grid; grid-template-columns: minmax(0, 44%) minmax(0, 1fr) 72px 92px; align-items: center; gap: 8px; padding: 2px 12px; border-bottom: 1px solid #191c22; font: 12px/1.6 ui-monospace, Menlo, monospace }",
  "[data-bar] { cursor: pointer } [data-bar]:hover { background: #171b22 }",
  "[data-span-name] { overflow: hidden; text-overflow: ellipsis; white-space: nowrap } [data-span-name] strong { font-weight: 400; color: #e6e8ec }",
  "[data-bar][data-where=backend] [data-dot], [data-bar][data-where=backend] [data-fill] { background: #4fd1c5 }",
  "[data-bar][data-failed=yes] [data-fill] { background: #ff8a94 }",
  "[data-track] { position: relative; height: 10px; background: #1a1d23; border-radius: 2px }",
  "[data-fill] { position: absolute; top: 1px; height: 8px; min-width: 2px; border-radius: 2px; background: #6ea8fe }",
  "[data-wait] { position: absolute; top: 4px; height: 2px; background: #f0b45a }",
  "[data-took] { text-align: right; color: #aab0bd }",
  "[data-bar] { position: relative }",
  "[data-bar][data-where=page] + [data-bar][data-where=backend], [data-bar][data-where=backend] + [data-bar][data-where=page] { margin-top: 20px; border-top: 1px dashed #5c4a24 }",
  "[data-bar][data-where=page] + [data-bar][data-where=backend]::before, [data-bar][data-where=backend] + [data-bar][data-where=page]::before { position: absolute; left: 12px; top: -19px; font: 10.5px/18px ui-monospace, Menlo, monospace; letter-spacing: 0.04em; color: #f0b45a }",
  "[data-bar][data-where=page] + [data-bar][data-where=backend]::before { content: '↓ over the network · backend' }",
  "[data-bar][data-where=backend] + [data-bar][data-where=page]::before { content: '↑ back in the page' }",
  "[data-bar][data-where=backend] { background: rgba(79, 209, 197, 0.04) }",
  "[data-bad] { color: #ff8a94 } [data-side] { color: #6b7280 }",
  "[data-chains] { color: #f0b45a }",
  "[data-spar-devtools] section { padding-bottom: 8px }",
].join("\n")

const dock = {
  position: "fixed",
  right: "12px",
  bottom: "12px",
  zIndex: "2147483000",
  display: "flex",
  flexDirection: "column-reverse",
  alignItems: "flex-end",
  gap: "8px",
  maxWidth: "min(620px, calc(100vw - 24px))",
  font: "13px/1.45 system-ui, sans-serif",
  color: "#141a22",
}

const toggle = {
  font: "inherit",
  padding: "6px 12px",
  borderRadius: "999px",
  border: "1px solid #1f3a8a",
  background: "#1d4ed8",
  color: "#ffffff",
  cursor: "pointer",
  position: "relative",
  zIndex: "1",
}

export const ToolsView = ({
  open,
  lanesShown,
  detailTab,
  spanAbout,
  event,
  inspector,
  travel,
  lanes,
  timeline,
  trace,
  stores,
}: {
  readonly open: UiState.UiState<boolean>
  readonly lanesShown: UiState.UiState<boolean>
  readonly detailTab: UiState.UiState<string>
  readonly spanAbout: Reactive.Reactive<string>
  readonly event: Element
  readonly inspector: Element
  readonly travel: Element
  readonly lanes: Element
  readonly timeline: Element
  readonly trace: Element
  readonly stores: Element
}) => (
  <aside aria-label="Spar devtools" data-spar-devtools="" data-spar-above-modals="" style={dock}>
    <style>{look}</style>
    <button
      aria-expanded={open}
      style={toggle}
      title="Open or close the devtools (Alt+Shift+D)"
      onClick={UiState.update(open, (shown) => !shown)}
    >
      Devtools
    </button>
    <div hidden={Reactive.map(open, (shown) => !shown)} data-spar-devtools-sheet="">
      <div data-spar-devtools-frame="">
        <header data-area="bar">
          <strong>Spar</strong>
          {travel}
          <span data-grow="" />
          <button
            aria-pressed={lanesShown}
            title="Show or hide the lanes (Alt+Shift+L): one row per slot, a tick per event; drag across them to scrub"
            onClick={UiState.update(lanesShown, (shown) => !shown)}
          >
            Lanes
          </button>
        </header>
        {lanes}
        <div data-area="events">{timeline}</div>
        <div data-area="trace">{trace}</div>
        <div data-area="detail">
          <nav data-tabs="" aria-label="Detail">
            <button
              aria-pressed={Reactive.map(detailTab, (tab) => tab === "event")}
              onClick={UiState.set(detailTab, "event")}
            >
              Event
            </button>
            <button
              aria-pressed={Reactive.map(detailTab, (tab) => tab === "span")}
              onClick={UiState.set(detailTab, "span")}
            >
              Span
            </button>
            <button
              aria-pressed={Reactive.map(detailTab, (tab) => tab === "stores")}
              onClick={UiState.set(detailTab, "stores")}
            >
              Stores
            </button>
          </nav>
          <div data-tab="" hidden={Reactive.map(detailTab, (tab) => tab !== "event")}>
            {event}
          </div>
          <div data-tab="" hidden={Reactive.map(detailTab, (tab) => tab !== "span")}>
            <section aria-label="Span">
              <h2>Span</h2>
              <pre aria-label="The picked span">
                {Reactive.map(spanAbout, (about) =>
                  about === "" ? "Pick a span in the trace to see it here." : about,
                )}
              </pre>
            </section>
          </div>
          <div data-tab="" hidden={Reactive.map(detailTab, (tab) => tab !== "stores")}>
            {stores}
          </div>
          {inspector}
        </div>
      </div>
    </div>
  </aside>
)

export const EntryView = ({
  seq,
  summary,
  current,
  onGoTo,
}: {
  readonly seq: string
  readonly summary: Reactive.Reactive<string>
  readonly current: Reactive.Reactive<boolean>
  readonly onGoTo: Action
}) => (
  <li aria-current={current}>
    <button onClick={onGoTo}>Go to {seq}</button>
    <code>{summary}</code>
  </li>
)

export const StoreView = (props: {
  readonly name: string
  readonly position: Reactive.Reactive<string>
  readonly state: Reactive.Reactive<string>
  readonly changed: Reactive.Reactive<string>
  readonly entries: Element
  readonly exported: Reactive.Reactive<string>
  readonly pasted: UiState.UiState<string>
  readonly problem: Reactive.Reactive<string>
  readonly onBack: Action
  readonly onForward: Action
  readonly onLive: Action
  readonly onExport: Action
  readonly onPaste: Handler<
    HTMLElementEventMap["input"] & { readonly currentTarget: HTMLElementTagNameMap["textarea"] }
  >
  readonly onLoad: Action
  readonly recorded: Reactive.Reactive<string>
  readonly onRecord: Action
}) => (
  <section aria-label={props.name}>
    <h3>{props.name}</h3>
    <p>
      Showing: <output aria-label={`${props.name} position`}>{props.position}</output>
    </p>
    <button onClick={props.onBack}>Back</button>
    <button onClick={props.onForward}>Forward</button>
    <button onClick={props.onLive}>Live</button>
    <ol aria-label={`${props.name} actions`}>{props.entries}</ol>
    <h4>What the action changed</h4>
    <pre aria-label={`${props.name} changed`}>{props.changed}</pre>
    <h4>State</h4>
    <pre aria-label={`${props.name} state`}>{props.state}</pre>
    <button onClick={props.onExport}>Export log</button>
    <textarea aria-label={`${props.name} exported log`} readOnly={true} value={props.exported} />
    <textarea
      aria-label={`${props.name} log to load`}
      value={props.pasted}
      onInput={props.onPaste}
    />
    <button onClick={props.onLoad}>Load log</button>
    <output aria-label={`${props.name} problem`}>{props.problem}</output>
    <button onClick={props.onRecord}>Record as a test</button>
    <textarea aria-label={`${props.name} recording`} readOnly={true} value={props.recorded} />
  </section>
)

export const DeadView = ({
  summary,
  onRetry,
  onDiscard,
}: {
  readonly summary: Reactive.Reactive<string>
  readonly onRetry: Action
  readonly onDiscard: Action
}) => (
  <li>
    <code>{summary}</code>
    <button onClick={onRetry}>Retry</button>
    <button onClick={onDiscard}>Discard</button>
  </li>
)

export const OutboxView = ({
  pending,
  dead,
}: {
  readonly pending: Reactive.Reactive<number>
  readonly dead: Element
}) => (
  <section aria-label="Outbox">
    <h2>Outbox</h2>
    <p>
      Waiting to send: <output aria-label="Outbox waiting">{pending}</output>
    </p>
    <ul aria-label="Not sent">{dead}</ul>
  </section>
)

export const PanelView = ({
  stores,
  outbox,
}: {
  readonly stores: Element
  readonly outbox: ReadonlyArray<Element>
}) => (
  <aside aria-label="Developer tools">
    <h2>Stores</h2>
    {stores}
    {outbox}
  </aside>
)
