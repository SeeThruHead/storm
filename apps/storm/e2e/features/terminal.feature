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

  Scenario: Four terminal panes and the chat all keep answering
    When I open 4 terminal panes
    Then 4 terminal panes are open
    When I send "Still answering"
    Then "storm-pm" replies "Got it: Still answering"
    When I type "echo pane-four-answers" in the last pane
    Then the last pane shows "pane-four-answers"
    When I close every terminal pane
    Then there is no terminal pane

  Scenario: A terminal pane keeps working after the connection drops
    Given the line to the server can be cut
    When I open it
    And I open 1 terminal pane
    And the line to the server is cut and comes back
    And I type "echo typed-after-the-drop" in the last pane
    Then the last pane shows "typed-after-the-drop"
    When I close every terminal pane
    Then there is no terminal pane

  Scenario: What the shell writes reaches the pane byte for byte
    Given the bytes reaching the browser are recorded from a fresh page load
    When I press Ctrl+A
    And I press "%"
    Then a terminal pane is open
    When the shell in the pane writes colours, wide characters and random base64 to the pane and to a file
    Then the bytes the pane received hold exactly what the shell wrote to the file
    When I press Ctrl+A
    And I press "x"
    Then there is no terminal pane
