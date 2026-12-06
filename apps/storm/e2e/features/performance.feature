Feature: Performance numbers on screen

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  @timings-not-judged
  Scenario: The panel shows live figures, and a slow server call is marked over its budget
    When I press Ctrl+A then "P"
    Then I see the performance numbers
    And the performance numbers include "Frame screen"
    And "Frame screen" is within its budget
    When I send "Take your time"
    And "storm-pm" replies "Got it: Take your time"
    Then the performance numbers include "Message wait storm-window to storm-pm"
    And "Server call SendFromWindow" is marked over budget
