# Spike: Thoth Flow for the graph view and editor

Ticket sto-mx0o. Branch `sk/spike-thoth-flow`, not for merging. Library: thoth-flow 0.3.1 (source read at `~/src/oss/thoth-flow`, commit 5bea269).

## What was built

- `apps/storm/src/client/builtins/ThothGraph.tsx`, the component `storm/thoth-graph`, placed on the Graph page under today's live graph. It takes the same graph and the same message pulse as `LiveGraph.tsx`, and the same positions from `graphLayout.ts` `draw()`, and hands them to Thoth's `mount()` inside `Part.host`.
- Nodes are drawn by a Thoth `NodeRenderer` (a rect with a liveness stroke and the name). Edges by an `EdgeRenderer` (straight, accent colour for talks, a moving dash when a message is on it).
- `benchGraph.ts`: `?bench` swaps the graph for 50 groups of 100 agents (5,000 nodes) with 7,000 talks edges (a ring of 5,000 and 2,000 cross edges), in both views. `?view=svg|thoth` shows only one of the two views. `?renderer=canvas2d` forces Thoth's fallback renderer. `?moving=N` marks the first N edges as carrying a message.
- `tools/thoth-measure.ts` (`bun run --cwd tools thoth:measure`) runs the measurements.

## How it was measured

- On STHDEV, headless Chromium 1.65.1 (Playwright), 1440 × 900 window, the fake backend (`STORM_BACKEND=fake`), the built client.
- Each case loads the page with its query, opens Graph, and waits for the first drawn node (today's view: the first `.graph-node`; Thoth: the first `onFrame`). That wait is "open".
- Then a 5 second scripted zoom and pan, the same path for both views. Today's view changes the SVG `viewBox`, and Thoth calls `setViewport`. The page records the time between every pair of `requestAnimationFrame` callbacks.
- Reported: frames drawn in the 5 seconds, the median and 95th percentile gap, the worst gap, and the count of gaps over 17.7 ms (missed 60 Hz frames). For Thoth, the last `getStats().frameMs` too (CPU time in its renderer).
- Each case ran three times. Drawing boxes were 596 × 754 for today's view and 564 × 480 for Thoth.
- Two GPUs. **RTX**: `--use-angle=gl-egl --ignore-gpu-blocklist` gives the RTX 5070 Ti through ANGLE. **SwiftShader**: headless Chromium's default with no flags, a software GL.
- "Shane's size" is the fake backend's graph: 26 nodes, larger than the 4 in `graph.json` that runs today, so it is the stricter of the two.
- Raw results are in `~/tmp/investigations/thoth-flow/results-*.json` on STHDEV.

## Results

Ranges are the three runs. A perfect run is 301 frames at a 16.7 ms median with 0 slow frames.

| Graph | View | GPU | Open | Frames in 5 s | p50 / p95 gap | Worst gap | Slow frames |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 26 nodes | today (SVG) | RTX | 9–12 ms | 301 | 16.7 / 16.8 | 16.8 | 0 |
| 26 nodes | Thoth | RTX | 14–128 ms | 301 | 16.7 / 16.7 | 16.8 | 0 |
| 26 nodes | today (SVG) | SwiftShader | 9–12 ms | 301 | 16.7 / 16.7 | 16.8 | 0 |
| 26 nodes | Thoth | SwiftShader | 50–65 ms | 301 | 16.7 / 16.7 | 16.8 | 0 |
| 5,000 / 7,000 | today (SVG) | RTX | 1.5–4.6 s | 39–87 | 33.3 / 50–1567 | 1.55 s | 35–81 |
| 5,000 / 7,000 | Thoth | RTX | 34–41 ms | 271–284 | 16.7 / 16.8 | 183 ms | 2–3 |
| 5,000 / 7,000 | today (SVG) | SwiftShader | 1.3–2.5 s | 60–111 | 33.3 / 50–1300 | 1.33 s | 53–102 |
| 5,000 / 7,000 | Thoth | SwiftShader | 177–303 ms | 135–145 | 33.3 / 50–67 | 217 ms | 118–124 |
| 5,000 / 7,000 | Thoth, Canvas 2D | RTX machine | 30–46 ms | 275–283 | 16.7 / 16.8 | 167 ms | 2–3 |
| 5,000 / 7,000 | Thoth, 1,000 moving edges | RTX | 35–221 ms | 274–293 | 16.7 / 16.8 | 167 ms | 1–3 |

- At Shane's size the two views can't be told apart: both hold 60 Hz with no missed frames. Thoth opens slightly later because it builds its GL context.
- At 5,000 nodes and 7,000 edges, today's view takes seconds to open and stalls for over a second during the zoom (the browser re-lays out and repaints thousands of SVG elements). Thoth holds 60 Hz on the GPU. The 2 or 3 slow frames are one hitch of about 170 ms on the first zoom step.
- On SwiftShader, Thoth drops to about 30 Hz at 5,000 nodes but never stalls. Today's view still stalls for over a second.
- Thoth's renderer CPU time stayed at 0.5–4 ms a frame (Canvas 2D the highest). The remaining frame time is in the GPU or the compositor.
- 1,000 animated edges cost nothing measurable on the GPU.
- The two views share `draw()`, so its cost at 5,000 nodes is inside Thoth's 34–41 ms open.
- Thoth reported 30 nodes on the 26-node graph with WebGL2 and 26 with Canvas 2D. I didn't chase why.

## The trade-offs

**Messages moving along edges.**
- Today a message is a dot (`circle.graph-pass`) travelling along its edge with CSS `offset-path`, one per message.
- Thoth has no moving marker. Its nearest feature is an animated dash on the edge style (`dash.speed`), which marches along the whole edge for as long as the edge is marked moving. That is what the spike draws. It shows that an edge is busy, not where a message is, and it can't show two messages on one edge.
- A real dot would need either an `EdgeRenderer.decorate` drawn per frame (decorations are display-listed, so this means a redraw each frame) or DOM dots in Thoth's `viewportLayer` positioned with `screenToFlowPosition`. The second keeps today's CSS animation but brings back DOM cost per message.
- The dash was measured at 1,000 moving edges with no cost. The dot was not built.

**Edit gestures.**
- Thoth's built-in gestures are pointer gestures: drag nodes (`onNodesChange`), drag from a handle to connect (`onConnect`), box select, and delete on a configurable key (handled by one `window` keydown listener).
- Today's `GraphEditor.tsx` is forms and keys: "Add a node" (n), "Connect" (e) with two selects, Remove (Delete), undo, and n/p to move the selection.
- Thoth would add drag-to-connect and placing nodes by hand. But positions are ours (`graphLayout.ts` columns), so a dragged position would have to be saved as a new fact, or thrown away on the next pulse.
- Every keyboard path the editor has today would still be needed, because Thoth gives no keyboard way to pick a node or an edge.
- The spike turned Thoth's gestures off (`nodesConnectable: false`, `deleteKeyCode: null`) and routes a click to the same `selectGraphNode` command the SVG uses.

**Theming with Storm tokens.**
- Thoth paints with RGBA values, not CSS. The spike reads `--raised`, `--border`, `--text`, `--accent`, `--idle` and the rest with `getComputedStyle` when it mounts and turns them into RGBA.
- That works, but a theme switch doesn't reach the canvas until it remounts or the renderers are rebuilt and `version` bumped. Text is drawn in its own text atlas, so the font comes from the renderer, not the page.
- Today's SVG takes the tokens from CSS directly and follows a theme change for free.

**Accessibility.** Measured with axe-core 4.14 on each view's region, and Playwright's aria snapshot.
- Thoth's `<canvas>` has no role, no label and no tabindex, and nothing inside the host is focusable. A screen reader gets nothing from it.
- What a reader gets in the spike is the visually-hidden "Nodes" list I added beside the canvas. It is turned off past 200 nodes, because listing 5,000 nodes is no help either.
- axe finds one violation in each view, the same in both: `scrollable-region-focusable` on the scrolling region.
- Today's view is also `aria-hidden` SVG with no role on its nodes, but it carries the hidden "Messages moving", "Messages on the way", "Queues" and "Machines" lists. Thoth changes nothing here: the accessible version is the hidden lists in both cases.
- Thoth's only aria is on its minimap (`role=img`) and controls (`role=toolbar`, labelled buttons), both off in the spike.

**How e2e journeys find a node.**
- Today: the journeys find the region by role ("Live graph") and read the hidden lists. A node itself has no role (`getByRole("button", { name: /storm-pm/ })` finds 0 in the SVG view).
- With Thoth there is no element per node at all, so the same holds and gets stricter. A journey can read the hidden lists or the editor's list. Clicking a node needs coordinates from `flowToScreenPosition` exposed to the test, which ties journeys to layout.

**Layout.**
- Thoth has no layout. It takes positions.
- Storm already lays out its own graph (`graphLayout.ts`: a column per slice group, stacked by rank), and the spike reuses it unchanged. Its cost at 5,000 nodes is inside Thoth's 34–41 ms open.
- elk or dagre would only be needed for a free-form graph with no slice columns. Neither was added, so their cost was not measured.
- `graphLayout.ts` does a linear find per edge endpoint (`centre`). That is fine at 7,000 edges, as measured, and is the first thing to make a map if graphs get much bigger.

## Recommendation

Don't replace today's graph view with Thoth Flow now. At the size Storm's graph actually is (4 nodes running, 26 in the fake backend), the SVG view holds 60 Hz with no missed frames, the same as Thoth. And the SVG view keeps what Thoth would cost us:
- a message drawn as a dot on its edge;
- theming straight from CSS tokens;
- elements a journey can find.

Thoth earns its place only past a few hundred nodes. At 5,000 nodes and 7,000 edges it holds 60 Hz on the GPU where the SVG stalls for over a second.

If Storm's graph ever heads toward thousands of nodes, Thoth is the candidate to come back to, used as a renderer only:
- our positions from `graphLayout.ts`;
- our hidden lists for readers and journeys;
- our forms and keys for editing;
- either the marching dash or a DOM dot layer for messages.
