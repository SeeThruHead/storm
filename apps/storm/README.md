# @storm/storm

The node: a Bun server (`src/main.ts`) that serves the built Spar client and, later, the RPC endpoint, plus
the client itself (`src/client`, components under `components/`, one folder per page under `pages/`).

| Command                      | What it does                                                                             |
| ---------------------------- | ---------------------------------------------------------------------------------------- |
| `bun run dev`                | Vite dev server with Spar's devtools on http://127.0.0.1:4311                            |
| `bun run build`              | Builds the client into `dist/`                                                           |
| `bun run start`              | Serves `dist/` on http://127.0.0.1:4310 (`STORM_PORT`, `STORM_HOST`, `STORM_CLIENT_DIR`) |
| `bun run moon run storm:e2e` | Builds, starts the real server and runs the Gherkin journeys in `e2e/features`           |
| `bun run e2e:browsers`       | Installs Playwright's Chromium                                                           |

End-to-end steps live in `e2e/steps` and find elements only by role and accessible name.
