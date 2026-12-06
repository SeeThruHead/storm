# Keyboard journeys walk to their target and check each prompt is listed once

- Date: 2026-12-06
- Who: storm-worker-foundation
- Decision: The prompt-jump journeys press Ctrl+A [ or ] one step at a time until the target prompt is current, bounded by the number of rail entries. They also assert that each prompt they sent is in the rail exactly once. They do not assert a total rail count, and they don't expect a single key press to land on a given prompt.
- Why: The e2e suite runs scenarios in parallel against one shared fake storm-pm, so other scenarios' messages land in the same rail, in between and after this scenario's prompts. In a failing run the reload prompt was entry 9 of 11, with two sent by that scenario. Walking to the target and checking each prompt appears once still fails when a prompt is unreachable or duplicated, and holds whatever else is in the rail.
- Alternatives: A rail count equal to the prompts sent, which can't hold on a shared server. Another option was to give each scenario its own server or agent, which is a larger change to the e2e harness. Retries were ruled out.
