Feature: Terminal panes

  Background:
    Given Storm is running
    When I open it

  Scenario: A dev server started in a pane keeps serving across a browser reload
    When I press Ctrl+A
    And I press "%"
    Then a terminal pane is open
    When I start a dev server in the pane
    Then the pane shows the dev server serving
    And the dev server answers "storm dev server"
    When I reload the browser
    Then a terminal pane is open
    And the pane shows the dev server serving
    And the dev server answers "storm dev server"
    When I press Ctrl+A
    And I press "x"
    Then there is no terminal pane
    And the dev server no longer answers
