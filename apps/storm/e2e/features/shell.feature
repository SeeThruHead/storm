Feature: The Storm shell

  Background:
    Given Storm is running
    When I open it

  Scenario: The standard screen runs left to right with fixed edges
    Then the columns run left to right as "sidebar, centre, right"
    And the "header" slot is 48 pixels tall
    And the "strip" slot is 86 pixels tall
    And the "sidebar" column is 248 pixels wide

  Scenario: Switching to another leader from the sidebar
    When I pick "homelab-keeper" in the sidebar
    Then "homelab-keeper" is current in the sidebar
    And the header reads "Homelab"

  Scenario: Picking an agent from the team strip
    When I pick the first agent on the team strip
    Then that agent is picked
    And the agent panel follows that agent

  Scenario: The Ctrl+A popup runs a real command
    When I press Ctrl+A
    Then I see the Ctrl+A popup listing "next in the sidebar" and "next layout"
    When I press "s"
    Then the Ctrl+A popup is closed
    And "homelab-keeper" is current in the sidebar

  Scenario: Swapping between two layout configs
    When I press Ctrl+A
    And I press "L"
    Then the columns run left to right as "centre, sidebar"
    And there is no agent panel
    And there is no team strip
    When I press Ctrl+A
    And I press "L"
    Then the columns run left to right as "sidebar, centre, right"

  Scenario: Switching to light carries the theme's text colour into every slot
    When I press Ctrl+A
    And I press "l"
    Then the shell is in the "light" theme
    And the agent panel's sessions use the theme's text colour
