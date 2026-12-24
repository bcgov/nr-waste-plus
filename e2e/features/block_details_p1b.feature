Feature: Reporting Unit Block Details — P1b high-fidelity assertions

  Exercises the generic steps in playwright/steps/{common,text,input,button}.steps.ts.
  The feature is domain-specific by design (URLs, fixtures, values); the steps
  themselves are reusable and carry no block-details wording.

  @loginAsIDIR
  Scenario: Summary values are scoped to the correct table rows
    Given the reporting unit API for "1000000001" returns the "Interior" district average unit
    And the API for "**/api/reporting-units/1000000001/12" returns the JSON fixture "e2e/playwright/fixtures/api/block-details-draft-with-summaries.json"
    And the API for "**/api/codes/harvest-statuses*" returns the JSON fixture "frontend/stub/__files/codes/harvest-statuses.json"
    And the API for "**/api/codes/maturity-types*" returns the JSON fixture "frontend/stub/__files/codes/maturity-types.json"
    And the API for "**/api/codes/district-average-criteria*" returns the JSON fixture "frontend/stub/__files/codes/district-average-criteria.json"
    When I visit "/reporting-units/1000000001/12"
    Then the "Waste assessment area summary table" table row "Primary mark" should contain "TM-PRIMARY"
    And the "Waste assessment area summary table" table row "Secondary mark" should contain "1.23"
    And the "Waste assessment area summary table" table row "Total net waste area (ha)" should contain "1.23"
    And the "District average volumes summary table" table row "Dispersed" should contain "2.5"
    And the "District average volumes summary table" table row "Total" should contain "0"
    When I select "Complete" from the "Harvest status" dropdown

  @loginAsIDIR
  Scenario: Legacy read-only fields and legacy link destination are scoped
    Given the reporting unit API for "34752" returns the "Interior" district average unit
    And the API for "**/api/reporting-units/34752/12" returns the JSON fixture "e2e/playwright/fixtures/api/block-details-legacy-with-summaries.json"
    When I visit "/reporting-units/34752/12"
    Then the "Primary logging complete" field should show "2024-05-01"
    And the "Client name" field should show "Canadian Forest Products Ltd."
    And the "Legacy data" link should point to "waste101ReportUnitDetailsAction.do?dataBean.p_reporting_unit_id=34752"

  @loginAsIDIR
  Scenario: The certify checkbox is required and can be checked
    Given the reporting unit API for "1000000001" returns the "Interior" district average unit
    And the block details API for "1000000001/12" returns the "draft" block
    When I visit "/reporting-units/1000000001/12"
    Then the "I hereby certify that none of the above conditions apply to this block" checkbox should be required
    When I check the "I hereby certify that none of the above conditions apply to this block" checkbox
    Then the "I hereby certify that none of the above conditions apply to this block" checkbox should be checked

  @loginAsIDIR
  Scenario: Save and Submit return to the reporting unit page
    Given the reporting unit API for "1000000001" returns the "Interior" district average unit
    And the block details API for "1000000001/12" returns the "draft" block
    When I visit "/reporting-units/1000000001/12"
    And I click on the "Save" button
    Then I should be on "/reporting-units/1000000001"
    When I visit "/reporting-units/1000000001/12"
    And I click on the "Submit" button
    Then I should be on "/reporting-units/1000000001"

  @loginAsIDIR
  Scenario: Clearing the PLC date shows the required validation message
    Given the reporting unit API for "1000000001" returns the "Interior" district average unit
    And the block details API for "1000000001/12" returns the "draft" block
    When I visit "/reporting-units/1000000001/12"
    And I type "5/1/2024" into the "Primary logging complete" input
    And I clear the "Primary logging complete" input
    Then the validation message "Primary logging complete date is required." should be visible
