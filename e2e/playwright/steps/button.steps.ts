import { expect, type Locator, type Page, type Response } from "@playwright/test";

import { Given, Then, When } from "../fixtures";
import { kindFromTags } from "../fixtures/shared-context.fixture.ts";
import { button, clickButton } from "../support/locators.ts";

const selectPreferenceOption = async (
  page: Page,
  target: Locator,
): Promise<void> => {
  await expect(target).toBeVisible({ timeout: 30_000 });
  const alreadySelected = await target.evaluate((el) =>
    el.classList.contains("selected-district"),
  );

  let saveResponse: Promise<Response> | undefined;
  if (!alreadySelected) {
    saveResponse = page.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        response.url().includes("/api/users/preferences"),
      { timeout: 30_000 },
    );
  }

  await target.click();
  await expect(target).toHaveClass(/selected-district/, { timeout: 30_000 });

  if (saveResponse) {
    const response = await saveResponse;
    expect(response.status()).toBeGreaterThanOrEqual(200);
    expect(response.status()).toBeLessThan(300);
  }
};

// Cypress' findButton accepts both buttons and links; the ordered locator probe
// in support/locators.ts keeps that contract without force clicks or sleeps.
When(
  "I click on the {string} button",
  async ({ page, sharedContexts, $tags }, name: string) => {
    await clickButton(page, name);
    if (name === "Log out") {
      // Logout revokes the shared context's tokens. Discard it so the next
      // scenario is reseeded from the saved state via ConnectionBudget.
      sharedContexts.invalidate(kindFromTags($tags));
    }
  },
);

When("I click on the {string} link", async ({ page }, name: string) => {
  await clickButton(page, name);
});

Then(
  "the profile settings button should show {string}",
  async ({ page }, name: string) => {
    const action = page.getByTestId("profile-action");
    await expect(action).toBeVisible({ timeout: 30_000 });
    await expect(action).toContainText(name);
  },
);

When("I select the client {string}", async ({ page }, clientNumber: string) => {
  const client = page
    .getByTestId("header-panel")
    .getByTestId(`district-select-${clientNumber}`)
    .getByRole("button");
  await selectPreferenceOption(page, client);
});

When("I select the district {string}", async ({ page }, districtName: string) => {
  // The district name lives on the <li aria-label>, while the button's own
  // accessible name also carries "ID <code>", so scope by the Cypress selector.
  const district = page
    .getByTestId("header-panel")
    .locator(`li[aria-label=${JSON.stringify(districtName)}] button`);
  await selectPreferenceOption(page, district);
});

When("I select no client", async ({ page }) => {
  const deselect = page
    .getByTestId("header-panel")
    .getByTestId("district-select-none")
    .getByRole("button");
  await selectPreferenceOption(page, deselect);
});

Then("no client should be selected", async ({ page }) => {
  const deselect = page
    .getByTestId("header-panel")
    .getByTestId("district-select-none")
    .getByRole("button");
  await expect(deselect).toHaveClass(/selected-district/, { timeout: 30_000 });
});

When("I close the profile panel", async ({ page }) => {
  const action = page.getByTestId("profile-action");
  await expect(action).toBeVisible();
  await action.click();
});

When("I click on the theme toggle", async ({ page }) => {
  // The toggle's aria-label names the mode it switches TO, so there is no
  // stable accessible name for "theme toggle" to click by.
  // TODO(a11y-name): Carbon HeaderGlobalAction has no "theme toggle" name.
  const toggle = page.getByTestId("theme-toggle");
  await expect(toggle).toBeVisible();
  await toggle.click();
});

Then(
  "the theme toggle should offer {string} mode",
  async ({ page }, mode: string) => {
    // TODO(a11y-name): the toggle is only addressable via its data-testid.
    const toggle = page.getByTestId("theme-toggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-label", `Switch to ${mode} mode`);
  },
);

Given("the app is in light mode", async ({ page }) => {
  // The aria-label names the target mode, so the current mode is the opposite.
  // Persisted preferences can start the account in dark mode; normalize first.
  // TODO(a11y-name): the toggle is only addressable via its data-testid.
  const toggle = page.getByTestId("theme-toggle");
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  if ((await toggle.getAttribute("aria-label")) === "Switch to light mode") {
    await toggle.click();
  }
  await expect(toggle).toHaveAttribute("aria-label", "Switch to dark mode");
});

When("I search", async ({ page }) => {
  // Register the response wait before the click so a fast response cannot be
  // missed. The click helper is called directly, not through a BDD step.
  const searchResponse = page.waitForResponse(
    (response) =>
      response.url().includes("/api/search/reporting-units") &&
      response.request().method() === "GET",
    { timeout: 15_000 },
  );
  // The advanced modal covers the page's Search button. Cypress force-clicked
  // through the overlay; Playwright uses the modal's own Search button instead.
  // TODO(a11y-name): the modal button has no unique role name beyond "Search".
  const modalSearch = page.locator("#as-modal-search-button-most");
  const target = (await modalSearch.isVisible()) ? modalSearch : await button(page, "Search");
  await target.click();
  await searchResponse;
});

Then(
  "the {string} link should point to {string}",
  async ({ page }, name: string, fragment: string) => {
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute(
      "href",
      expect.stringContaining(fragment),
    );
  },
);
