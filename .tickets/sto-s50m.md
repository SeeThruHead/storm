---
id: sto-s50m
status: closed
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


## Notes

**2026-12-06T07:13:20Z**

6 Dec, main run 4727: a second vendored Spar test failed under load, after CI's two retries: test/crash.test.ts 'a value that cannot be shown and a load that dies behind a placeholder are reported' (line 137) got only 'TypeError: cannot shout that' and not 'report never loaded'. The commit on main (chat faces) doesn't touch Spar, so this is timing under load, like the form-log test.
