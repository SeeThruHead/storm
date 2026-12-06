Feature: Timeline

  Background:
    Given Storm is running
    When I open it

  Scenario: A message typed in the chat shows on the Timeline as it travels
    When I send "Ship the timeline"
    And I open the Timeline
    Then the rows about "Ship the timeline" are, newest first:
      | actor        | kind    | text                                       |
      | storm-queue  | Plan    | enqueued Ship the timeline                 |
      | storm-pm     | Message | to storm-lead: Ship the timeline           |
      | storm-pm     | Message | to storm-window: Got it: Ship the timeline |
      | storm-window | Message | to storm-pm: Ship the timeline             |
    When I show only the "Plan" kind
    Then the rows about "Ship the timeline" are, newest first:
      | actor       | kind | text                       |
      | storm-queue | Plan | enqueued Ship the timeline |
    When I show every kind again
    And I show only what "storm-window" did
    Then the rows about "Ship the timeline" are, newest first:
      | actor        | kind    | text                           |
      | storm-window | Message | to storm-pm: Ship the timeline |
    When I open the row "to storm-pm: Ship the timeline"
    Then I see my message "Ship the timeline" in the chat
