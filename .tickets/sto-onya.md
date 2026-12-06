---
id: sto-onya
status: open
deps: []
links: []
created: 2026-12-06T08:56:37Z
type: task
priority: 2
assignee: Shane Keulen
parent: sto-5jk5
---
# Vendored Spar tests ignore slow-render notes unless they test them

Three vendored Spar tests have failed main or a PR under CI load for one reason: a render passed View.SlowAfter's 16 ms default, Spar logged a 'waited' note, and a test that asserts an exact log list saw one entry too many (patches 0003 tools.test, 0004 form.test; crash.test in 0002 was a related timing wait). Seven test files assert exact lists against Timeline.Recorder: query, notice, backend, router, typing, form, waited. Fix the class, not the instance: Spar's testing helpers (spar/testing mount) default View.SlowAfter to infinity, and waited.test.ts, which tests the slow note, sets its own limit. That is a change to Spar's testing API, so it goes upstream in ~/code/spar through its owner, then into Storm with spar:refresh; a vendored patch only if upstream can't take it soon.

## Acceptance Criteria

No vendored Spar test can see a slow-render note unless it sets View.SlowAfter itself; waited.test.ts still proves the note; 20 forced parallel runs of spar-spar:test under heavy load pass.

