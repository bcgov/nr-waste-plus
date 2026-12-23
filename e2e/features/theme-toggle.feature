Feature: Theme toggle

  @loginAsBCeID
  Scenario: Toggle from light mode to dark mode
    Given I visit "/clients"
    And the app is in light mode
    Then the theme toggle should offer "dark" mode
    When I click on the theme toggle
    Then the theme toggle should offer "light" mode

  @loginAsBCeID
  Scenario: Persist the dark theme across a page reload
    Given I visit "/clients"
    And the app is in light mode
    When I click on the theme toggle
    Then the theme toggle should offer "light" mode
    When I reload the page
    Then the theme toggle should offer "light" mode
