# A deploy disables every older holder and refuses to run on stale unit files

- **Date:** 2026-12-06
- **Who:** storm-worker-keeper, asked by storm-lead
- **Decision:** After starting the new release's holder, `tools/deploy.ts` disables every `storm-holder@<instance>` enabled in `~/.config/systemd/user/default.target.wants`, not only the previous release's; if the switch then fails it enables them again. Before building, it compares the installed `storm.service` and `storm-holder@.service` with the commit's copies in `apps/storm/deploy` (read with `git show`, so nothing is built first) and refuses, saying to copy them and reload, when either differs or is missing.
- **Why:** The first deploy found no release history, so it had no previous release and left `storm-holder@1debd21` enabled; an enabled older instance can start first at boot and come up as the newest holder. A unit change that ships in a commit but is never copied would run the new code under the old unit without anyone noticing.
- **Alternatives:** Disabling only instances named in the history (misses holders from before the history); copying the units automatically (changes the machine's service setup without a person seeing it, and a bad unit would take Storm down on the next restart).
