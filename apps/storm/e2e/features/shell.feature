Feature: The Storm shell

  Scenario: Opening Storm shows the slices sidebar
    Given Storm is running
    When I open it
    Then I see the slices sidebar
    And the slices sidebar lists the "Storm" slice
