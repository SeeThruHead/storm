Feature: Keys pressed while the page loads

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  Scenario: Ctrl+A % pressed before the terminals arrive opens one pane once they do
    Given the page reloads with the server's answers held back
    When I press Ctrl+A
    And I press "%"
    Then I see the status "Ctrl+A % waits for the page to load."
    When the server's answers are let through
    Then a terminal pane is open
    And exactly one terminal was started
    And the status is gone
    When I press Ctrl+A
    And I press "x"
    Then there is no terminal pane
