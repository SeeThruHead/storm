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
      | storm-pm     | Decision | Answer "Ship the timeline" in the chat before passing it on |
      | Shane        | Message | through storm-window to storm-pm: Ship the timeline |
    When I show only the "Plan" kind
    Then the rows about "Ship the timeline" are, newest first:
      | actor       | kind | text                       |
      | storm-queue | Plan | enqueued Ship the timeline |
    When I show every kind again
    And I show only what "Shane" did
    Then the rows about "Ship the timeline" are, newest first:
      | actor        | kind    | text                           |
      | Shane | Message | through storm-window to storm-pm: Ship the timeline |
    When I open the row "through storm-window to storm-pm: Ship the timeline"
    Then I see my message "Ship the timeline" in the chat

  Scenario: The timeline opened from a team shows that team, and Everything shows all of it
    When I send "Scope the timeline"
    And I press Ctrl+A then "T"
    Then the timeline level is "storm-pm"
    And the timeline has rows about "Scope the timeline"
    When I pick the "Everything" level
    Then the timeline level is "Everything"
    And the timeline has rows about "Scope the timeline"

  Scenario: An agent's decision waits under Decisions until Shane marks it, and the mark is kept
    When I send "Plan the risk review"
    And I open the Timeline
    And I show the Decisions
    Then the decision about "Plan the risk review" shows "Why: Shane is waiting in the window"
    And the decision about "Plan the risk review" offers the marks "fine, question, terrible"
    When I mark the decision about "Plan the risk review" "terrible"
    Then the decision about "Plan the risk review" is marked "terrible"
    When I reload the browser
    And I open the Timeline
    And I show the Decisions
    Then the decision about "Plan the risk review" is marked "terrible"
    When I mark the decision about "Plan the risk review" "fine"
    Then no decision about "Plan the risk review" is listed
    When I leave the Decisions
    And I show only the "Risk" kind
    Then the risk about "Plan the risk review" offers the marks "watching, handled"

  Scenario: Filtering to one agent shows only what that agent did
    When I send "Hand the audit over"
    And I open the Timeline
    And I show only what "storm-pm" did
    Then every row on the Timeline is by "storm-pm"
    And the rows about "Hand the audit over" are, newest first:
      | actor    | kind     | text                                                          |
      | storm-pm | Message  | to storm-lead: Hand the audit over                            |
      | storm-pm | Message  | to storm-window: Got it: Hand the audit over                  |
      | storm-pm | Decision | Answer "Hand the audit over" in the chat before passing it on |

  Scenario: A message sent shows on a watching Timeline within the arrival budget
    Given the Timeline is open in another window
    When I send "Count the milliseconds" and start the clock
    Then the other window's Timeline shows "through storm-window to storm-pm: Count the milliseconds" within the arrival budget
