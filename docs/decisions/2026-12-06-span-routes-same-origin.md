# The span routes are served by the Storm server on its own origin

- Date: 2026-12-06
- Who: storm-worker-foundation, with storm-lead
- Decision: The server answers GET /@spar/backend/0/spans and /@spar/backend/0/spans/:traceId itself (Traces.routes, mounted beside the API), and the built index.html sets sparBackends to 1, so the devtools fetch the server half of a trace from the page's own origin. Effect RPC carries the trace and span ids with each call, so server spans join the click's trace with no extra wiring.
- Why: In the built client there is no Vite proxy, and one origin means no CORS and the same reach as the API. Today that reach is localhost through the sth-seat tunnel. When Storm starts asking who is connecting (sto-290l), these routes need the same check as the API.
- Alternatives: A separate port or a proxy for the spans. That's more moving parts, and the reach would differ from the API's.
