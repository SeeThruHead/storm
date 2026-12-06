# The client build has a 2-minute limit in CI, and Spar's service check visits each state once

- Date: 2026-12-06
- Who: storm-worker-foundation, with storm-lead and Spar's agent
- Decision: Two Spar patches. 0006 backports upstream eb2d963, which walks each (component, services around it) state once. 0007 makes the check follow each declaration in the mount's layer once. CI builds the client on its own, uncached, before the other checks (`heavy timeout 120 bun run moon run storm:build --force`), and fails the run if that takes more than 2 minutes.
- Why: #56 made Live.ts import Thread.ts, which widened what the client's layer reaches. The per-path layer walk then took the build from 1m40s to six minutes, and the 4310 deploy went down when the build ran past the unit's start timeout. Nothing caught it because the build still passed. Profiling put the time in the layer walk, not the component walk: with only the upstream walk fix the check still ran past 2 minutes, and with both it takes under a second. The whole client build now takes about 3 seconds, so 2 minutes leaves a lot of headroom and only a real blow-up trips it.
- Alternatives: Only the upstream fix, which isn't enough for Storm. Turning the whole-program check off in builds would lose the service check it gives. A time limit on the whole CI job would say neither which step slowed nor when.
