import { atRun, described, type Diagnostic, type Where } from "./render/build/diagnostics.ts"

export type { Diagnostic, Kind } from "./render/build/diagnostics.ts"

const atBuild = {
  SPAR_PROP_READ_ONCE: {
    kind: "build",
    what: "A prop of a view is read outside its JSX, where it would be read once and never follow a change.",
    fix: "Read it in the JSX, as {props.count + 1}, or make the value in the component's Effect. Take the props whole, or name them plainly: no defaults, rest or nested patterns.",
  },
  SPAR_EFFECT_IN_A_HOLE: {
    kind: "build",
    what: "An expression in a view changes something. It runs again whenever what it reads changes.",
    fix: "Change state in a handler or the component's Effect. To order or filter a list use toSorted, toReversed, toSpliced or filter, which make a new one.",
  },
  SPAR_ROW_WITHOUT_A_KEY: {
    kind: "build",
    what: "A row of a list has no key, so it could not be told apart from the others when the list changes.",
    fix: "Give the row's element a key from the item: items.map((item) => <li key={item.id}>{item.name}</li>).",
  },
  SPAR_ROW_NOT_FOLLOWED: {
    kind: "build",
    what: "A row of a list is not one element made from the item, so the build cannot follow it.",
    fix: "Take the item alone (whole, or its fields by name) and return one element: no index, defaults, rest, statements or fragment. Put a choice inside the element, and filter the list before mapping it.",
  },
  SPAR_VIEW_OF_NEEDS_A_FUNCTION: {
    kind: "build",
    what: "View.of was given something other than a view's name or a function written in place, or Props.view something other than a function written in place, so the build cannot see what it reads.",
    fix: "Write the view inside it: View.of((props: { readonly count: number }) => <p>{props.count + 1}</p>).",
  },
  SPAR_SPREAD_AFTER_HANDLER: {
    kind: "build",
    what: "An element has a spread after a handler, a ref or a use. What is in the spread silently replaces it.",
    fix: "Give behaviour as parts, which are joined: <button use={menu.trigger} onClick={mine}>. Or write the spread first, where what the element writes itself is what it has.",
  },
  SPAR_TWO_SPREADS: {
    kind: "build",
    what: "An element has two spreads. The second silently replaces what both have: a handler, a ref, an id.",
    fix: "Give behaviour as parts, which are joined: <button use={[tip.trigger, menu.trigger]}>. Put plain props in one record.",
  },
  SPAR_JSX_OUTSIDE_VIEW: {
    kind: "build",
    what: "JSX is in a place the build does not follow: a call, || or ??, or an expression of a function that is not a view.",
    fix: "In a view, choose with a ternary or && and draw a list with .map and a key. Give a view to Effect.map as View.of(view), and name a function used as a tag like a component.",
  },
  SPAR_JSX_BEFORE_ITS_EFFECT: {
    kind: "build",
    what: "JSX given to Effect.succeed or Effect.as is made before that Effect runs, so the components in it miss the services it is provided and its place in the tree.",
    fix: "Make the JSX when the Effect runs: Effect.map(effect, (props) => <jsx />), or Effect.sync(() => <jsx />) when there is nothing to build.",
  },
  SPAR_EFFECT_RUN_IN_VIEW: {
    kind: "build",
    what: "A view cannot run an Effect.",
    fix: "Yield the work in the component's Effect, the generator before the view, and return the result as a prop.",
  },
  SPAR_STATE_OUTSIDE_STORE: {
    kind: "build",
    what: "A Ref, a SubscriptionRef or a variable that is assigned again is state the log cannot see.",
    fix: "Hold state in a Store (Store.Tag, placed with .layer or beside a view with .with) or in UiState.make, so every change is an action in the one log the devtools read.",
  },
  SPAR_CHILD_NEEDS_A_SERVICE: {
    kind: "build",
    what: "A component drawn inside another needs a service that nothing above it provides: not the layer given to App.mount, and not a store beside a component it is drawn in. TypeScript cannot see this through JSX, so the build checks it.",
    fix: "Add the service's layer to the layer given to App.mount (or App.hydrate, or Server.render), or ship the store beside the component that needs it with TheStore.with(Component).",
  },
  SPAR_WAIT_IN_COMPONENT: {
    kind: "build",
    what: "A component's Effect does not wait. Whatever it waits for holds back every component below it, and their queries start late: a waterfall.",
    fix: "Declare the data with a Query and ask for it (yield* TheQuery.ask(input)); the handle is there at once and the view shows its status.",
  },
  SPAR_BACKEND_AROUND_SPAR: {
    kind: "build",
    what: "fetch, XMLHttpRequest, WebSocket, EventSource, sendBeacon, FetchHttpClient.layer, a socket dialled with Socket.makeWebSocket and other client libraries go around Backend, so the call is not a span or an entry in the log.",
    fix: "Call a backend through Backend: Backend.rpc for an Effect RPC group, the HttpClient that Backend.layer provides for HttpApi and JSON clients, or Backend.layerSocket for a WebSocket.",
  },
} as const satisfies Readonly<Record<string, Diagnostic>>

const elsewhere = {
  SPAR_NEEDLESS_WAIT: {
    kind: "types",
    what: "A query that takes no input was given one, such as a value made from another query. It would wait for that value for nothing, so it does not compile: the argument is not assignable to parameter of type 'void' (TS2345).",
    fix: "Ask for it with no argument, yield* TheQuery.ask(), so it starts with the others. Give a query an input made from another query's value only when its request needs that value.",
  },
  SPAR_UNHANDLED_FAILURE: {
    kind: "types",
    what: "Query.valueOf was given a query that can fail. It reads only the value, so a failure would show as nothing at all, as if still loading. It does not compile: the handle is not assignable to SPAR_UNHANDLED_FAILURE (TS2345).",
    fix: "Say what the view shows when it fails: Query.shown(handle, { loading, failed, loaded }) for every state, or Query.valueOr(handle, (error) => fallback) for a value to use in its place. Query.valueOf is for queries whose failure is Schema.Never.",
  },
  SPAR_REDUCER_STATE_UNTYPED: {
    kind: "types",
    what: "A store action's reducer has no type on its state parameter, so the store's state is unknown. The compiler then also says a command comes from an index signature (TS4111) or is possibly undefined (TS2722).",
    fix: "Give the reducer its state type: Store.action(Payload, (state: State, payload) => ...). Every reducer in the store needs it.",
  },
  SPAR_ROUTE_UNDER_CLOSED: {
    kind: "types",
    what: "A route was declared under a route that does not end with /*.",
    fix: "End the parent route's path with /* so it is a layout that has routes under it.",
  },
  SPAR_TOOL_NO_STORE: {
    kind: "tools",
    what: "An agent asked about a store the open app does not have.",
    fix: "Call list_stores for the ones there are.",
  },
  SPAR_TOOL_NO_COMPONENT: {
    kind: "tools",
    what: "An agent asked about a place where no component is mounted.",
    fix: "Call list_components for the ones there are.",
  },
  SPAR_TOOL_NO_UI_STATE: {
    kind: "tools",
    what: "An agent set UI state that is not there, or with a value that does not fit its Schema.",
    fix: "Call get_ui_state for each component's UI state by path and name, and send a value of the same shape.",
  },
  SPAR_TOOL_NO_TOOL: {
    kind: "tools",
    what: "The shell command named a tool the agents' server does not have.",
    fix: 'Run "tools" to list the ones there are.',
  },
  SPAR_TOOL_NO_PAGE: {
    kind: "tools",
    what: "An agent chose a page that is not open.",
    fix: "Call list_pages for the ones there are.",
  },
} as const satisfies Readonly<Record<string, Diagnostic>>

export const all = { ...atBuild, ...atRun, ...elsewhere }

export type Code = keyof typeof all

export const text = (code: Code, options: Where): string => described(code, all[code], options)
