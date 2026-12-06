Feature: Terminal panes

  Background:
    Given Storm is running
    When I open it

  Scenario: A dev server started in a pane keeps serving across a browser reload
    When I press Ctrl+A
    And I press "%"
    Then a terminal pane is open
    When I start a dev server on port 4391 in the pane
    Then the pane shows "serving on 4391"
    And port 4391 answers "storm dev server"
    When I reload the browser
    Then a terminal pane is open
    And the pane shows "serving on 4391"
    And port 4391 answers "storm dev server"
    When I press Ctrl+A
    And I press "x"
    Then there is no terminal pane
    And port 4391 no longer answers
