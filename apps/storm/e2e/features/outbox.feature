Feature: Nothing I send is lost

  Background:
    Given Storm is running
    And the line to the server can be cut
    When I open it

  Scenario: A message sent while the line is down waits, then arrives once when it comes back
    When the line to the server goes down
    And I send "Sent while the line was down" while the line is down
    Then "Sent while the line was down" is waiting to send
    When the line to the server comes back
    Then "storm-pm" replies "Got it: Sent while the line was down" exactly once
    And I see my message "Sent while the line was down" in the chat
    And nothing is waiting to send

  Scenario: A message sent while the line is down is still sent after the page reloads
    When the line to the server goes down
    And I send "Kept across the reload" while the line is down
    Then "Kept across the reload" is waiting to send
    When I reload the browser
    And the line to the server comes back
    Then "storm-pm" replies "Got it: Kept across the reload" exactly once
    And I see my message "Kept across the reload" in the chat
    And nothing is waiting to send
