---
id: sto-s50m
status: open
deps: []
links: []
created: 2026-12-06T05:36:10Z
type: bug
priority: 3
assignee: storm-lead
---
# Flaky vendored Spar test: form log under load

vendor/spar packages test/form.test.ts, 'a form's state is the component's UI state > typing, leaving a field and a refused submit are in the log, and can be put back', failed once in six forced runs of the pre-push task set (moon run :typecheck :lint :format :test --force) on STHDEV, while every package's tests ran in parallel: AssertionError, expected [ 'waited SignupView', …(2) ] to deeply equal [ …(2) ]. It passes alone. Looks timing dependent under CPU load. Spar changes only through a patch in vendor/spar/patches, or upstream in ~/code/spar. Seen while working on sto-qnth.

## Acceptance Criteria

The test passes reliably when the whole pre-push task set runs in parallel, fixed upstream or by a recorded patch.

