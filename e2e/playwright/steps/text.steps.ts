import { expect } from "@playwright/test";

import { Then } from "../fixtures";
import { openAppIfBlank } from "../fixtures/app-ready.ts";
import { textPattern } from "../support/text.ts";

Then("I can read {string}", async ({ page }, text: string) => {
  // Cypress' login hook had already landed on /search for these scenarios.
  await openAppIfBlank(page);
  await expect(page.getByText(textPattern(text)).first()).toBeVisible({
    timeout: 30_000,
  });
});

Then("I cannot see {string}", async ({ page }, text: string) => {
  await openAppIfBlank(page);
  await expect(page.getByText(textPattern(text))).toHaveCount(0);
});

Then("I wait for the text {string} to appear", async ({ page }, text: string) => {
  await expect(page.getByText(textPattern(text)).first()).toBeVisible({
    timeout: 30_000,
  });
});

Then(
  "I wait for the text {string} to appear after {string}",
  async ({ page }, text: string, waitFor: string) => {
    // Playwright has no Cypress aliases; the named value is the response URL
    // fragment to wait for before asserting the content.
    await page.waitForResponse((response) => response.url().includes(waitFor), {
      timeout: 10_000,
    });
    await expect(page.getByText(textPattern(text)).first()).toBeVisible({
      timeout: 30_000,
    });
  },
);

Then("the {string} tab should be selected", async ({ page }, tabName: string) => {
  await expect(page.getByRole("tab", { name: tabName, exact: true })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

Then(
  "the {string} field should show {string}",
  async ({ page }, label: string, value: string) => {
    // Carbon's readonly <dt> carries the label in aria-label, but the
    // accessible "term" role does not expose it as a queryable name.
    const term = page.getByRole("term").filter({ hasText: label }).first();
    await expect(term.locator("..").getByRole("definition")).toHaveText(value);
  },
);

Then(
  "the {string} table row {string} should contain {string}",
  async ({ page }, table: string, row: string, value: string) => {
    const summaryTable = page.getByRole("table", { name: table });
    // Page-rooted `has` locator: a table-rooted one would look for a nested
    // table inside the row and never match.
    const rows = summaryTable
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: row }) });
    await expect(rows.first()).toContainText(value);
  },
);

Then(
  "the validation message {string} should be visible",
  async ({ page }, message: string) => {
    await expect(page.getByText(message, { exact: true }).first()).toBeVisible();
  },
);
