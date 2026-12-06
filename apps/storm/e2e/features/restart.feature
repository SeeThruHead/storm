Feature: Terminals outlive the server

  Scenario: A shell keeps running and its screen comes back across a server restart
    Given Storm runs with a terminal holder
    When I open that Storm
    And I open 1 terminal pane
    And I type "export KEPT=across-the-restart" in the last pane
    And I type "echo before-the-restart" in the last pane
    Then the last pane shows "before-the-restart"
    When the server restarts
    And I reload the browser
    Then the last pane shows "before-the-restart"
    When I type "echo still-$KEPT" in the last pane
    Then the last pane shows "still-across-the-restart"
    When I close every terminal pane
    Then there is no terminal pane

  Scenario: An upgrade hands new terminals to a newer holder and the old one leaves when its shells end
    Given Storm runs with a terminal holder
    When I open that Storm
    And I open 1 terminal pane
    And I type "export KEPT=in-the-old-holder" in the last pane
    When a newer holder starts
    And the server restarts
    And I reload the browser
    Then 1 terminal pane is open
    And I open another terminal pane
    And I type "echo $KEPT-still" in the first pane
    Then the first pane shows "in-the-old-holder-still"
    When I type "exit" in the first pane
    Then the first holder exits
    When I type "echo the-new-pane-answers" in the last pane
    Then the last pane shows "the-new-pane-answers"
    When I close every terminal pane
    Then there is no terminal pane

  Scenario: After a reboot a shell comes back under its pane with its earlier screen
    Given Storm runs with a terminal holder
    When I open that Storm
    And I open 1 terminal pane
    And I type "echo before-the-reboot" in the last pane
    Then the last pane shows "before-the-reboot"
    When the machine reboots
    And I reload the browser
    Then the last pane shows "restored after a restart"
    And the last pane shows "before-the-reboot"
    When I type "echo after-$((40 + 2))" in the last pane
    Then the last pane shows "after-42"
    When I close every terminal pane
    Then there is no terminal pane
