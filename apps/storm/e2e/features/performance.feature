Feature: Performance stays inside its budgets

  Background:
    Given Storm is running
    When I open it

  Scenario: The measured numbers for a round trip to the PM are all within budget
    When I press Ctrl+A then "P"
    Then I see the performance numbers
    When I send "How fast is this?"
    And "storm-pm" replies "Got it: How fast is this?"
    Then the performance numbers include "Message wait storm-window to storm-pm"
    And the performance numbers include "Server call SendFromWindow"
    And the performance numbers include "Frame screen"
    And no performance number is over budget
