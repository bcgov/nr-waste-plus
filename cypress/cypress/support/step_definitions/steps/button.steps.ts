import {
  Given,
  When,
  Then,
  Step,
} from "@badeball/cypress-cucumber-preprocessor";
import { findButton } from "../../helpers";

When("I click on the {string} button", (name: string) => {
  buttonClick(name);
});

When("I click on the {string} link", (name: string) => {
  buttonClick(name);
});

Then("the profile settings button should show {string}", (name: string) => {
  cy.get('[data-testid="profile-action"]', { timeout: 30_000 })
    .should("be.visible")
    .should("contain.text", name);
});

/**
 * Clicks a preference option button (client, district, or clear) and waits for
 * the asynchronous `PUT /api/users/preferences` save when the selection changes.
 */
const selectPreferenceOption = (buttonSelector: string): void => {
  cy.get(buttonSelector, { timeout: 30_000 })
    .should("be.visible")
    .then(($button) => {
      const alreadySelected = $button.hasClass("selected-district");
      if (!alreadySelected) {
        cy.intercept("PUT", "**/api/users/preferences").as("savePreferences");
      }
      cy.wrap($button).click();
      cy.get(buttonSelector, { timeout: 30_000 }).should(
        "have.class",
        "selected-district",
      );
      if (!alreadySelected) {
        cy.wait("@savePreferences", { timeout: 30_000 })
          .its("response.statusCode")
          .should("be.within", 200, 299);
      }
    });
};

When("I select the client {string}", (clientNumber: string) => {
  selectPreferenceOption(
    `[data-testid="header-panel"] [data-testid="district-select-${clientNumber}"] button`,
  );
});

When("I select the district {string}", (districtName: string) => {
  // Scope to the header panel and match the option by its aria-label. An
  // unscoped `button:contains(...)` would also match the profile action button,
  // which displays the already-selected district name, toggling the panel shut.
  selectPreferenceOption(
    `[data-testid="header-panel"] li[aria-label="${districtName}"] button`,
  );
});

When("I select no client", () => {
  selectPreferenceOption(
    '[data-testid="header-panel"] [data-testid="district-select-none"] button',
  );
});

Then("no client should be selected", () => {
  cy.get(
    '[data-testid="header-panel"] [data-testid="district-select-none"] button',
    { timeout: 30_000 },
  ).should("have.class", "selected-district");
});

When("I close the profile panel", () => {
  cy.get('[data-testid="profile-action"]').should("be.visible").click();
});

When("I click on the theme toggle", () => {
  cy.get('[data-testid="theme-toggle"]').should("be.visible").click();
});

Then("the theme toggle should offer {string} mode", (mode: string) => {
  cy.get('[data-testid="theme-toggle"]')
    .should("be.visible")
    .and("have.attr", "aria-label", `Switch to ${mode} mode`);
});

Given("the app is in light mode", () => {
  // The toggle's aria-label names the mode it switches TO, so the current
  // mode is the opposite. Persisted user preferences can start the account in
  // dark mode; normalize before asserting a specific toggle announcement.
  cy.get('[data-testid="theme-toggle"]', { timeout: 30_000 })
    .should("be.visible")
    .then(($toggle) => {
      if ($toggle.attr("aria-label") === "Switch to light mode") {
        cy.wrap($toggle).click();
      }
      cy.get('[data-testid="theme-toggle"]').should(
        "have.attr",
        "aria-label",
        "Switch to dark mode",
      );
    });
});

When("I search", function () {
  // Register the route before clicking so the alias is ready for the request.
  cy.intercept("GET", "**/api/search/reporting-units*").as(
    "searchReportingUnits",
  );

  Step(this, 'I click on the "Search" button');
  // A request should be observed immediately after the click. Keep this short so
  // an alias or application failure is reported instead of consuming a CI minute.
  cy.wait("@searchReportingUnits", { timeout: 15 * 1000 });
});

/**
 * Attempts to click a button by trying multiple selectors in priority order.
 *
 * Cypress commands are NOT Promises — they don't have .catch(). findButton
 * resolves the matching selector synchronously against the DOM inside a single
 * bounded `cy.get().should()`, so a missing element fails once with a clear
 * message instead of burning a hand-rolled retry loop.
 *
 * Selector priority is documented on findButton.
 */
const buttonClick = (
  name: string,
  waitForIntercept: string = "",
  waitForTime: number = 1,
  // The app layout is Suspense-wrapped: after cy.visit the header (and any
  // icon-only header button) mounts only once the lazy route chunk resolves,
  // which routinely takes longer on a CI runner than on a workstation. 20 s is a
  // hard ceiling — one bounded wait, not 50 stacked ones.
  timeout: number = 20_000,
  selector: string = "body",
) => {
  const interceptTimeout = waitForTime * 1000;

  const button = findButton(name, timeout, selector);
  button.click({ force: true });

  if (waitForIntercept) {
    cy.wait(`@${waitForIntercept}`, { timeout: interceptTimeout });
  } else if (waitForTime) {
    cy.wait(waitForTime);
  }
};
