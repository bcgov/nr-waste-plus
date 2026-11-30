import { expect } from '@playwright/test';

import { setupWasteSearchMocks } from './e2e.setup';

import { test } from '@/config/tests/coverage.setup';
import { mockApiResponsesWithStub } from '@/config/tests/e2e.helper';

// Carbon 1.121 adds a per-instance suffix to the FilterableMultiSelect input id
// (district-multi-select-<suffix>-input). Match the stable prefix and suffix so the
// locator works on 1.118 and 1.121.
const DISTRICT_INPUT = '[id^="district-multi-select-"][id$="-input"]';

test.describe('Waste Search - URL-Populated Filters', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    await setupWasteSearchMocks(page, testInfo.project.metadata.userType, {
      includeSearchRoutes: true,
    });
    await page.goto('/search');
  });

  test('fills main search term from URL', async ({ page }) => {
    const term = 'RANDOM-TERM-123';

    await page.goto(`/search?mainSearchTerm=${encodeURIComponent(term)}`);

    const searchBox = page.getByRole('searchbox');
    await expect(searchBox).toHaveValue(term);
  });

  test('fills district with one value from URL', async ({ page }) => {
    await page.goto('/search?district=DFN');

    const districtInput = page.locator(DISTRICT_INPUT);
    await expect(page.getByTestId('dt-district-DFN')).toBeVisible();
    await expect(districtInput).toHaveAttribute('placeholder', 'DFN');
  });

  test('fills district with multiple values from URL', async ({ page }) => {
    await page.goto('/search?district=DFN,DCK');

    const districtInput = page.locator(DISTRICT_INPUT);
    await expect(page.getByTestId('dt-district-DFN')).toBeVisible();
    await expect(page.getByTestId('dt-district-DCK')).toBeVisible();
    await expect(districtInput).toHaveAttribute('placeholder', /^(DFN, DCK|DCK, DFN)$/);
  });

  test('fills Client in advanced search from URL clientNumbers @idir-only', async ({ page }) => {
    await mockApiResponsesWithStub(
      page,
      'forest-clients/byNameAcronymNumber**',
      'forest-clients/byNameAcronymNumber-pg0.json',
    );

    await page.goto('/search?clientNumbers=00049597');

    await page.getByTestId('advanced-search-button-most').click();

    const clientInput = page.getByRole('combobox', { name: 'Client' });
    await expect(clientInput).toHaveValue(/00049597/);
  });

  test('changes district placeholder from default to selected district code', async ({ page }) => {
    const districtInput = page.locator(DISTRICT_INPUT);
    await expect(districtInput).toHaveAttribute('placeholder', 'District');

    await districtInput.click();
    await page.getByRole('option', { name: 'Fort Nelson' }).click();

    await expect(districtInput).toHaveAttribute('placeholder', 'DFN');
  });

  test('changes district placeholder style to vivid color when selected', async ({ page }) => {
    const districtInput = page.locator(DISTRICT_INPUT);

    const defaultPlaceholderColor = await districtInput.evaluate((el) => {
      return globalThis.getComputedStyle(el, '::placeholder').color;
    });

    await districtInput.click();
    await page.getByRole('option', { name: 'Fort Nelson' }).click();

    // Wait for the placeholder text to update before evaluating color,
    // ensuring React's state update has propagated to the DOM.
    await expect(districtInput).toHaveAttribute('placeholder', 'DFN');

    const selectedPlaceholderColor = await districtInput.evaluate((el) => {
      return globalThis.getComputedStyle(el, '::placeholder').color;
    });

    expect(selectedPlaceholderColor).not.toBe(defaultPlaceholderColor);
  });

  test('updates URL querystring when search values are set', async ({ page }) => {
    const searchBox = page.getByRole('searchbox');
    await searchBox.fill('query-sync-check');
    await searchBox.blur();

    const districtInput = page.locator(DISTRICT_INPUT);
    await districtInput.click();
    await page.getByRole('option', { name: 'Fort Nelson' }).click();

    await expect(page).toHaveURL(/mainSearchTerm=query-sync-check/);
    await expect(page).toHaveURL(/district=DFN/);
  });
});
