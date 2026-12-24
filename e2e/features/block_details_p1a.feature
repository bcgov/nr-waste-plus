Feature: Reporting Unit Block Details — P1a reference scenarios

  Four scenarios that use only step definitions already present in
  e2e/playwright/steps/. This file is a plan artifact: copy it into
  e2e/features/block_details_p1a.feature to make it discoverable, then run
  `PW_FEATURES=features/block_details_p1a.feature npm run pw:test` from e2e/.

  Companion artifacts in this folder:
    README.md               index and promotion steps
    p1b-missing-steps.md    eight phrases that still need definitions
    locators-and-values.md  roles, test IDs and captured values
    playwright/             exploration scripts, snapshots, label matrices

  @loginAsIDIR
  Scenario: Interior district average shows interior-only submission fields
    Given the reporting unit API for "1000000001" returns the "Interior" district average unit
    And the block details API for "1000000001/12" returns the "draft" block
    When I visit "/reporting-units/1000000001/12"
    Then I can read "Block ID 12"
    And I can read "Submission details"
    And I can read "Waste assessment area summary"
    And I can read "District average volumes summary"
    And I can read "Additional requirements"
    And I can read "BEC zone"
    And I can read "Benchmark zone"
    And I cannot see "Maturity"
    And I cannot see "Heli logging"
    And I cannot see "Cable yarding (ha)"

  @loginAsIDIR
  Scenario: Coast district average shows coast-only submission fields
    Given the reporting unit API for "1000000000" returns the "Coast" district average unit
    And the block details API for "1000000000/12" returns the "draft" block
    When I visit "/reporting-units/1000000000/12"
    Then I can read "Submission details"
    And I can read "Maturity"
    And I can read "Heli logging"
    And I can read "Cable yarding (ha)"
    And I can read "Ground based (ha)"
    And I can read "Skyline logging (ha)"
    And I cannot see "BEC zone"

  # The legacy tag is driven by the block stub's isLegacy flag; the RU stub only
  # supplies the summary values (a grade-less RU step needs a live backend).
  @loginAsIDIR
  Scenario: Legacy reporting unit renders read-only with the legacy data tag
    Given the reporting unit API for "34752" returns the "Interior" district average unit
    And the block details API for "34752/12" returns the "legacy" block
    When I visit "/reporting-units/34752/12"
    Then I can read "Legacy data"
    And I can read "2024-05-01"
    And I can read "Client name"
    And I can read "Canadian Forest Products Ltd."
    And I cannot see "Add secondary timber mark"
    And no switch should be visible

  @loginAsIDIR
  Scenario: D11 certify follows the piles-burnt switch and card buttons switch tabs
    Given the reporting unit API for "1000000001" returns the "Interior" district average unit
    And the block details API for "1000000001/12" returns the "draft" block
    When I visit "/reporting-units/1000000001/12"
    Then I can read "I hereby certify that none of the above conditions apply to this block"
    When I toggle the "Were any piles on this block burnt prior to submission?" switch on
    Then I cannot see "I hereby certify that none of the above conditions apply to this block"
    When I toggle the "Were any piles on this block burnt prior to submission?" switch off
    Then I can read "I hereby certify that none of the above conditions apply to this block"
    When I click on the "Go to area calculator" button
    Then the "Area calculator" tab should be selected
    And I can read "Area calculator"
    And I can read "Block area"
    When I visit "/reporting-units/1000000001/12"
    And I click on the "View volume details" button
    Then the "Waste volumes" tab should be selected
    When I visit "/reporting-units/1000000001/12"
    And I click on the "Add attachments" button
    Then the "Attachments" tab should be selected
