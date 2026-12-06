Feature: Spar's devtools in the built Storm

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  Scenario: Ctrl+A D opens the devtools, and a chat send is one trace from the page to the server
    Then Spar's devtools are hidden
    When I press Ctrl+A then "D"
    Then Spar's devtools are open
    When I send "Trace this send"
    And I open the trace of the command that queued my first message
    Then the trace runs through "page Commands.send", "page SendFromWindow", "backend SendFromWindow", "backend Graph.sendFromWindow" and "page storm/client/Live/messagesSent"
    When I press Ctrl+A then "D"
    Then Spar's devtools are hidden

  Scenario: A stored secret never reaches the devtools or the server's spans
    When I store "gitea-value-8c41f" as the "Gitea token"
    Then the secret request says the "Gitea token" is stored
    When I press Ctrl+A then "D"
    Then the devtools' history holds the "StoreSecret" call
    And "gitea-value-8c41f" is nowhere in the devtools
    And the server's spans hold the "StoreSecret" call but not "gitea-value-8c41f"

  Scenario: A token sent to the server never reaches its spans
    When a request reaches the server carrying the token "storm-token-6f1d0c" in a cookie, a header and the query
    Then the server's spans hold the "GET" request but not "storm-token-6f1d0c"
