Feature: Who sent a message

  Scenario: An agent testing the chat shows as itself, not as Shane
    Given Storm runs with a terminal holder
    And the browser carries the token in "storm-lead"'s vault
    When I open that Storm
    And I send "Checking the composer" as "storm-lead"
    Then the chat shows "Checking the composer" from "storm-lead", not from Shane
    And "storm-lead" has the same face in the chat as on the team strip
    When I open the Timeline
    And I show only the "Message" kind
    Then the rows about "Checking the composer" are, newest first:
      | actor      | kind    | text                                               |
      | storm-pm   | Message | to storm-lead: Checking the composer               |
      | storm-pm   | Message | to storm-window: Got it: Checking the composer     |
      | storm-lead | Message | through storm-window to storm-pm: Checking the composer |
