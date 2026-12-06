Feature: Nothing I send is lost

  Background:
    Given a Storm of its own is running
    And the line to the server can be cut
    When I open my own Storm

  Scenario: A message whose answer was lost is shown not confirmed, never sent again on its own, and sent once when I ask
    When the line to the server goes down
    And I send "Sent while the line was down" while the line is down
    Then "Sent while the line was down" is not confirmed
    When the line to the server comes back
    And I send "Sent after the line came back"
    Then "storm-pm" replies "Got it: Sent after the line came back" exactly once
    And "Sent while the line was down" is still not confirmed
    When I send "Sent while the line was down" again
    Then "storm-pm" replies "Got it: Sent while the line was down" exactly once
    And nothing is waiting to send

  Scenario: A settings change made while the line is down is saved once it comes back, even across a reload
    When the line to the server goes down
    And I press Ctrl+A
    And I press "l"
    Then the shell is in the "light" theme
    When I reload the browser
    And the line to the server comes back
    Then the shell is in the "light" theme
    And Storm opened in another window is in the "light" theme
