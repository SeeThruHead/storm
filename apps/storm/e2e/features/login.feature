Feature: Logging in as the owner

  Scenario: A browser Storm doesn't know is refused, the page and every call alike
    Given the browser carries no credential
    When I open Storm without logging in
    Then the page says Storm doesn't know this browser and how to log in
    And a call for the inbox with no token is refused as unidentified

  Scenario: A Storm told to assume its owner opens the Graph page in a browser with no credential
    Given a Storm that assumes its owner is running
    And the browser carries no credential
    When I open the Storm that assumes its owner
    And I open the Graph page
    Then no call it makes is refused as unidentified

  Scenario: The login command's one-time link logs a browser in, and only once
    Given a Storm of its own is running
    And the browser carries no credential
    When I follow the link the login command prints for my own Storm
    Then my own Storm opens as Shane
    When a second browser follows the same link
    Then the second browser gets the refusal page and no cookie
