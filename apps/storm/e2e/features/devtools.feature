Feature: The Effect UI inspector in the built Storm

  Background:
    Given a Storm of its own is running
    When I open my own Storm

  Scenario: Ctrl+A D shows the inspector, and a chat send shows in its timeline
    Then the Effect UI inspector is hidden
    When I press Ctrl+A then "D"
    Then the Effect UI inspector is shown
    When I send "Trace this send"
    And I open the Effect UI inspector
    Then its timeline holds a "DraftSent" message
    When I press Ctrl+A then "D"
    Then the Effect UI inspector is hidden

  Scenario: A chat send is one trace from the page through the server
    Then sending "Trace this send" is one trace from the page's "SendFromWindow" request through the server's "SendFromWindow" and "Graph.sendFromWindow"

  Scenario: A stored secret never reaches the inspector or the server's spans
    When I store "gitea-value-8c41f" as the "Gitea token"
    Then the secret request says the "Gitea token" is stored
    When I press Ctrl+A then "D"
    And I open the Effect UI inspector
    Then its timeline holds a "SecretGiven" message
    And "gitea-value-8c41f" is nowhere in the inspector
    And the server's spans hold the "StoreSecret" call but not "gitea-value-8c41f"

  Scenario: A token sent to the server never reaches its spans
    When a request reaches the server carrying the token "storm-token-6f1d0c" in a cookie, a header and the query
    Then the server's spans hold the "GET" request but not "storm-token-6f1d0c"
