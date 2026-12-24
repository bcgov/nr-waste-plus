import { expect, test } from '@playwright/test';
import { injectAxe } from 'axe-playwright';

import { runA11yAudit } from '@/config/tests/a11y.helper';
import { setupAppShellMocks } from '@/config/tests/app.setup';
import { mockJwt } from '@/config/tests/auth.helper';
import { mockApiResponses } from '@/config/tests/e2e.helper';

// ── Constants ─────────────────────────────────────────────────────────────────

const RU_ID = 468;
const BLOCK_ID = 12;
const ROUTE_PATH = `/reporting-units/${RU_ID}/${BLOCK_ID}`;

/** Reporting-unit payload used by the a11y audit. */
const reportingUnitPayload = {
  id: RU_ID,
  client: { code: '00002022', description: 'Canadian Forest Products Ltd.' },
  clientStatus: { code: 'ACT', description: 'Active' },
  grade: { code: 'IN', description: 'Interior' },
  sampling: { code: 'DA', description: 'District Average' },
  district: { code: 'DKM', description: 'Coast Mountains District' },
};

/**
 * Block details payload — the page runs a dual query (RU + block) and only
 * renders the banner when both succeed, so the block endpoint must be mocked
 * alongside the reporting-unit one.
 */
const blockDetailsPayload = {
  id: BLOCK_ID,
  reportingUnitId: RU_ID,
  blockType: 'DISTRICT_AVERAGE',
  draft: true,
  plcDate: null,
  revision: 1,
  isLegacy: false,
};

/**
 * Block details payload with supplied area and volume summaries, so the audit covers the
 * summary tables and the inline harvest-method dropdown rather than empty cards.
 */
const richBlockDetailsPayload = {
  ...blockDetailsPayload,
  wasteAssessmentAreaSummary: {
    primary: { timberMarkId: 'TM-100', netWasteAreaHa: 1.25 },
    secondary: [{ timberMarkId: 'TM-101', netWasteAreaHa: 0.5 }],
    totalNetWasteAreaHa: 1.75,
  },
  districtAverageVolumesSummary: {
    rows: [
      {
        populationType: 'Dispersed',
        wasteType: 'H– Historic waste information',
        harvestMethodCode: 'G',
        assessmentMethod: 'D - District average',
        wasteLevel: 'X - Not stratified',
        netWasteAreaHa: 1.25,
        totalBillableVolumeM3: 10.5,
        totalCutControlVolumeM3: 4.2,
      },
    ],
    totals: { totalBillableVolumeM3: 10.5, totalCutControlVolumeM3: 4.2 },
  },
};

test.describe('<ReportingUnitBlockDetailsPage />', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    const idirMetadata = { ...testInfo.project.metadata, userType: 'idir' };
    await setupAppShellMocks(page, idirMetadata.userType);
    await mockApiResponses(page, `reporting-units/${RU_ID}`, 200, 'application/json', {
      ...reportingUnitPayload,
    });
    await mockApiResponses(
      page,
      `reporting-units/${RU_ID}/${BLOCK_ID}`,
      200,
      'application/json',
      blockDetailsPayload,
    );
    // The a11y workflow keeps the block details flag off (matching the other
    // reporting-unit flags there), so inject it at runtime: params.js loads
    // with `defer` before the main bundle, so window.config is set before
    // env.ts evaluates featureFlags on page load.
    await page.route('**/data/params.js', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: `window.config = { VITE_FEATURE_FLAGS: '{"reporting-unit-block-details-enabled":true}' };`,
      }),
    );
    await mockJwt(page, idirMetadata);
    await page.goto(ROUTE_PATH, { waitUntil: 'networkidle' });
    await page.waitForLoadState('domcontentloaded');
    await injectAxe(page);
  });

  test('simple accessibility run', async ({ page }) => {
    // Assert the audited page is the block details page, not a redirect target.
    const heading = page.locator('h1', { hasText: `Block ID ${BLOCK_ID}` });
    await expect(heading).toBeVisible();
    await runA11yAudit(page, undefined);
  });

  test('check a11y for the whole page and axe run options', async ({ page }) => {
    // Assert the audited page is the block details page, not a redirect target.
    const heading = page.locator('h1', { hasText: `Block ID ${BLOCK_ID}` });
    await expect(heading).toBeVisible();
    await runA11yAudit(page, undefined);
  });

  test('audits the first tab with supplied area and volume summaries', async ({ page }) => {
    await mockApiResponses(
      page,
      `reporting-units/${RU_ID}/${BLOCK_ID}`,
      200,
      'application/json',
      richBlockDetailsPayload,
    );
    await page.reload({ waitUntil: 'networkidle' });
    await injectAxe(page);

    await expect(page.locator('h1', { hasText: `Block ID ${BLOCK_ID}` })).toBeVisible();
    await expect(
      page.getByRole('combobox', {
        name: 'Harvest method for Dispersed, H– Historic waste information',
      }),
    ).toBeVisible();
    await runA11yAudit(page, undefined);
  });

  test('audits the read-only first tab for a legacy block', async ({ page }) => {
    await mockApiResponses(page, `reporting-units/${RU_ID}/${BLOCK_ID}`, 200, 'application/json', {
      ...richBlockDetailsPayload,
      isLegacy: true,
    });
    await page.reload({ waitUntil: 'networkidle' });
    await injectAxe(page);

    await expect(page.locator('h1', { hasText: `Block ID ${BLOCK_ID}` })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'District average volumes summary' }),
    ).toBeVisible();
    await expect(page.getByRole('combobox', { name: /Harvest method for/ })).toHaveCount(0);
    await runA11yAudit(page, undefined);
  });

  /* eslint-disable testing-library/prefer-screen-queries -- Playwright specs query `page`, not a Testing Library render result; the rule misfires here exactly as it does in the e2e specs, where eslint.config.js disables it. */
  test('audits the area calculator tab', async ({ page }) => {
    await mockApiResponses(page, `reporting-units/${RU_ID}/${BLOCK_ID}`, 200, 'application/json', {
      ...richBlockDetailsPayload,
    });
    await page.reload({ waitUntil: 'networkidle' });
    await injectAxe(page);

    await page.getByRole('button', { name: 'Go to area calculator' }).click();

    await expect(page.getByRole('tab', { name: 'Area calculator' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('heading', { level: 2, name: 'Area calculator' })).toBeVisible();
    await runA11yAudit(page, undefined);
  });

  test('supports a keyboard-only path through the area calculator road table', async ({ page }) => {
    // Enter on the summary-card action selects the tab without a pointer.
    await page.getByRole('button', { name: 'Go to area calculator' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('tab', { name: 'Area calculator' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    const roadName = page.getByRole('textbox', {
      name: 'Road name for section of road assessed',
    });
    await expect(roadName).toHaveCount(0);

    // Enter on the add control appends a row and moves focus into it.
    await page.getByRole('button', { name: 'Add road section' }).focus();
    await page.keyboard.press('Enter');
    await expect(roadName).toHaveCount(1);
    await expect(roadName).toBeFocused();

    // Tab walks every enabled control in the row in DOM order, so a control that
    // becomes unreachable by keyboard fails this journey instead of being skipped
    // over by a direct focus() call.
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('combobox', { name: 'Is it accounted for in starting area?' }),
    ).toBeFocused();

    // The cutting-authority select renders disabled in this fixture, so Tab
    // skips it by design; assert that rather than expecting focus, so a change
    // to either state is visible here.
    await expect(
      page.getByRole('combobox', { name: 'Cutting authority is it located in' }),
    ).toBeDisabled();

    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('textbox', { name: 'Section starts from road station (m)' }),
    ).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('textbox', { name: 'Section ends at road station (m)' }),
    ).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.getByRole('combobox', { name: 'One-sided or two-sided?' })).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.getByRole('combobox', { name: 'Road surface status' })).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Edit' })).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Replicate' })).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Delete' })).toBeFocused();

    // Enter on the focused delete action removes the row again.
    await page.keyboard.press('Enter');
    await expect(roadName).toHaveCount(0);
    await expect(page.getByText('No road sections yet.')).toBeVisible();

    await runA11yAudit(page, undefined);
  });

  test('audits the read-only area calculator for a submitted block', async ({ page }) => {
    await mockApiResponses(page, `reporting-units/${RU_ID}/${BLOCK_ID}`, 200, 'application/json', {
      ...richBlockDetailsPayload,
      state: 'SUBMITTED',
    });
    await page.reload({ waitUntil: 'networkidle' });
    await injectAxe(page);

    await page.getByRole('button', { name: 'Go to area calculator' }).click();

    const areaPanel = page.getByRole('tabpanel', { name: 'Area calculator' });
    await expect(areaPanel.getByText('Read only')).toBeVisible();
    await expect(areaPanel.getByRole('button', { name: 'Add road section' })).toHaveCount(0);
    await runA11yAudit(page, undefined);
  });
  /* eslint-enable testing-library/prefer-screen-queries */
});
