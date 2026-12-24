import { expect, test } from '@playwright/test';
import { DateTime } from 'luxon';

import { setupAppShellMocks } from '@/config/tests/app.setup';
import { mockJwt } from '@/config/tests/auth.helper';
import { mockApi, mockApiResponses } from '@/config/tests/e2e.helper';

// ── Constants ─────────────────────────────────────────────────────────────────

const RU_ID = 468;
const BLOCK_ID = 12;
const ROUTE_PATH = `/reporting-units/${RU_ID}/${BLOCK_ID}`;

/** Reporting-unit payload used by every happy-path test. */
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
 * renders the banner when both succeed, so every test expecting the banner
 * must mock `reporting-units/{ruId}/{blockId}` as well.
 */
const blockDetailsPayload = {
  id: BLOCK_ID,
  reportingUnitId: RU_ID,
  blockType: 'DISTRICT_AVERAGE',
  draft: true,
  plcDate: null,
  revision: 1,
  isLegacy: false,
  licenseNumber: 'A00123',
  cuttingPermit: '75',
  timberMark: '75/1AD',
  updatedAt: '2026-01-15T10:30:00Z',
  wasteAssessmentAreaSummary: {
    primary: {
      timberMarkId: 'TM-PRIMARY',
      netWasteAreaHa: null,
    },
    secondary: [{ timberMarkId: 'TM-SEC', netWasteAreaHa: 1.23 }],
    totalNetWasteAreaHa: 1.23,
  },
  districtAverageVolumesSummary: {
    rows: [
      {
        populationType: 'Dispersed',
        wasteType: 'Roadside',
        harvestMethodCode: 'Ground Skid',
        assessmentMethod: 'Ocular Estimate',
        wasteLevel: 'Stratum',
        netWasteAreaHa: 2.5,
        totalBillableVolumeM3: null,
        totalCutControlVolumeM3: null,
      },
    ],
    totals: {
      totalBillableVolumeM3: 0,
      totalCutControlVolumeM3: 0,
    },
  },
};

test.describe('Reporting Unit Block Details', () => {
  const setupCodeMocks = async (page: Parameters<typeof mockApiResponses>[0]) => {
    await mockApiResponses(page, 'codes/harvest-statuses*', 200, 'application/json', [
      { code: 'COM', description: 'Complete' },
      { code: 'INC', description: 'Incomplete' },
      { code: 'NOA', description: 'N/A' },
    ]);
    await mockApiResponses(page, 'codes/maturity-types', 200, 'application/json', [
      { code: 'IM', description: 'Immature' },
      { code: 'MAT', description: 'Mature' },
    ]);
    // The page fires all three codes queries with a notification target, so an
    // unstubbed one fails at the network level and replaces the alert under
    // test with "Network Connection Failed".
    await mockApiResponses(page, 'codes/district-average-criteria*', 200, 'application/json', [
      { code: '1', description: 'Forestry Licence to Cut with a volume limit.', areas: [] },
      { code: '7', description: 'A cutblock smaller than 2.0 ha.', areas: [] },
    ]);
  };

  test.beforeEach(async ({ page }, testInfo) => {
    await setupAppShellMocks(page, testInfo.project.metadata.userType);
    await mockJwt(page, testInfo.project.metadata);
  });

  // The block details route is ADMIN-only, and the BCeID mock user carries only
  // client-scoped roles — every scenario below therefore runs on the IDIR project.
  test('renders title and read-only summary', async ({ page }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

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
    await setupCodeMocks(page);
    await page.goto(ROUTE_PATH);
    await page.waitForLoadState('domcontentloaded');

    await expect(
      page.getByRole('heading', { level: 1, name: `Block ID ${BLOCK_ID}` }),
    ).toBeVisible();
    await expect(page.getByText('View block details')).toBeVisible();

    await expect(page.getByTestId('block-details-summary')).toBeVisible();
    await expect(page.getByTestId('card-item-content-client-name')).toHaveText(
      'Canadian Forest Products Ltd.',
    );
    await expect(page.getByTestId('card-item-content-client-id')).toHaveText('00002022');
    await expect(page.getByTestId('card-item-content-district')).toHaveText(
      'DKM - Coast Mountains District',
    );
    await expect(page.getByTestId('card-item-content-grades')).toHaveText('Interior');
    await expect(page.getByTestId('card-item-content-sampling-option')).toHaveText(
      'DA - District Average',
    );
    await expect(page.getByTestId('card-item-content-licence-no.')).toHaveText('A00123');
    await expect(page.getByTestId('card-item-content-cutting-permit')).toHaveText('75');
    await expect(page.getByTestId('card-item-content-timber-mark')).toHaveText('75/1AD');
    await expect(page.getByTestId('card-item-content-survey-date')).toHaveText('-');
    await expect(page.getByTestId('card-item-content-fta-status')).toHaveText('-');
    await expect(page.getByTestId('card-item-content-last-updated')).toHaveText(
      DateTime.fromISO('2026-01-15T10:30:00Z').toFormat('DD'),
    );
    await expect(page.getByText('Created on')).toHaveCount(0);

    const wasteAssessmentCard = page.getByRole('region', {
      name: 'Waste assessment area summary',
    });
    await expect(wasteAssessmentCard).toBeVisible();
    await expect(wasteAssessmentCard.getByText('Primary mark')).toBeVisible();
    await expect(wasteAssessmentCard.getByText('TM-PRIMARY')).toBeVisible();
    await expect(wasteAssessmentCard.getByText('Secondary mark')).toBeVisible();
    await expect(wasteAssessmentCard.getByText('TM-SEC')).toBeVisible();
    await expect(wasteAssessmentCard.getByText('1.23').first()).toBeVisible();
    const totalRow = wasteAssessmentCard.getByRole('row').filter({
      hasText: 'Total net waste area (ha)',
    });
    await expect(totalRow).toContainText('1.23');
    const primaryRow = wasteAssessmentCard.getByRole('row').filter({ hasText: 'TM-PRIMARY' });
    await expect(primaryRow).toContainText('-');

    const volumesCard = page.getByRole('region', {
      name: 'District average volumes summary',
    });
    await expect(volumesCard).toBeVisible();
    // Scope to the cell: the harvest-method dropdown's hidden label also
    // contains the population type ("Harvest method for Dispersed, …").
    await expect(volumesCard.getByRole('cell', { name: 'Dispersed', exact: true })).toBeVisible();
    await expect(volumesCard.getByText('Ground Skid')).toBeVisible();
    const volumesTotalRow = volumesCard.getByRole('row').filter({ hasText: 'Total' }).last();
    await expect(volumesTotalRow).toContainText('0');

    // No edit controls in the read-only design.
    await expect(page.getByRole('button', { name: /edit/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /delete/i })).toHaveCount(0);
  });

  test('renders breadcrumb with both crumbs clickable', async ({ page }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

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
    await setupCodeMocks(page);
    await page.goto(ROUTE_PATH);
    await page.waitForLoadState('domcontentloaded');

    // Scope to the breadcrumb container to avoid matching side nav links.
    const breadcrumb = page.locator('.page-title-breadcrumb');
    await expect(breadcrumb.getByText(`Reporting unit ${RU_ID}`)).toBeVisible();
    await expect(breadcrumb.getByText(`Block ${BLOCK_ID}`)).toBeVisible();

    // D6: both crumbs are clickable. "Block {blockId}" points at this route,
    // so clicking it stays on the block details page.
    await breadcrumb.getByText(`Block ${BLOCK_ID}`).click();
    await expect(page).toHaveURL(new RegExp(`/reporting-units/${RU_ID}/${BLOCK_ID}$`));

    await breadcrumb.getByText(`Reporting unit ${RU_ID}`).click();
    await expect(page).toHaveURL(new RegExp(`/reporting-units/${RU_ID}$`));
  });

  test('moves focus to the page heading on mount', async ({ page }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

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
    await setupCodeMocks(page);
    await page.goto(ROUTE_PATH);

    const heading = page.getByRole('heading', { level: 1, name: `Block ID ${BLOCK_ID}` });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    await expect(heading).toHaveAttribute('tabindex', '-1');
  });

  test('keeps the block page and flags the summary when only the RU query fails', async ({
    page,
  }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

    // The block endpoint always answers 200, so the page must stay on the
    // block view: only the summary card degrades, never the not-found state.
    await mockApiResponses(
      page,
      `reporting-units/${RU_ID}/${BLOCK_ID}`,
      200,
      'application/json',
      blockDetailsPayload,
    );
    await setupCodeMocks(page);

    await mockApi(page, `reporting-units/${RU_ID}`, async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          status: 500,
          title: 'Internal Server Error',
          detail: 'An unexpected error occurred.',
        }),
      });
    });

    await page.goto(ROUTE_PATH);
    await page.waitForLoadState('domcontentloaded');

    await expect(
      page.getByRole('heading', { level: 1, name: `Block ID ${BLOCK_ID}` }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Reporting Unit Block not found' })).toHaveCount(
      0,
    );
    await expect(page.getByText('Reporting unit summary unavailable')).toBeVisible();

    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Internal Server Error');
  });

  test('shows the alert banner on failure and recovers after retry', async ({ page }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

    // The block endpoint is the authority on block existence: it answers 500
    // once, so the not-found state and its alert render, then recovers on the
    // retry refetch. The RU endpoint stays healthy throughout.
    await mockApiResponses(page, `reporting-units/${RU_ID}`, 200, 'application/json', {
      ...reportingUnitPayload,
    });
    await setupCodeMocks(page);

    let attempts = 0;
    await mockApi(page, `reporting-units/${RU_ID}/${BLOCK_ID}`, async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            status: 500,
            title: 'Internal Server Error',
            detail: 'An unexpected error occurred.',
          }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(blockDetailsPayload),
      });
    });

    await page.goto(ROUTE_PATH);
    await page.waitForLoadState('domcontentloaded');

    await expect(
      page.getByRole('heading', { name: 'Reporting Unit Block not found' }),
    ).toBeVisible();
    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('Internal Server Error');

    await page.getByTestId('rublock-retry').click();

    await expect(
      page.getByRole('heading', { level: 1, name: `Block ID ${BLOCK_ID}` }),
    ).toBeVisible();
    await expect(page.getByTestId('block-details-summary')).toBeVisible();
    expect(attempts).toBeGreaterThan(1);
  });

  test('fetches and exposes harvest status and maturity code options on block details', async ({
    page,
  }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

    const maturityRequests: string[] = [];
    const harvestRequests: string[] = [];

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
    await mockApi(page, 'codes/harvest-statuses*', async (route) => {
      harvestRequests.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { code: 'COM', description: 'Complete' },
          { code: 'INC', description: 'Incomplete' },
          { code: 'NOA', description: 'N/A' },
        ]),
      });
    });
    await mockApi(page, 'codes/maturity-types', async (route) => {
      maturityRequests.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { code: 'IM', description: 'Immature' },
          { code: 'MAT', description: 'Mature' },
        ]),
      });
    });

    await page.goto(ROUTE_PATH);
    await page.waitForLoadState('domcontentloaded');

    await expect(
      page.getByRole('heading', { level: 1, name: `Block ID ${BLOCK_ID}` }),
    ).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Harvest status' })).toBeVisible();

    await expect.poll(() => harvestRequests.length).toBeGreaterThan(0);
    await expect.poll(() => maturityRequests.length).toBeGreaterThan(0);
    expect(harvestRequests[0]).toContain('reportingUnitId=468');
    expect(harvestRequests[0]).toContain('blockId=12');
  });

  test('area calculator: assembles the tab, adds and deletes a road section, shows the advisory total', async ({
    page,
  }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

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
    await setupCodeMocks(page);
    await page.goto(ROUTE_PATH);
    await page.waitForLoadState('domcontentloaded');

    // Enter the tab from the Waste assessment area summary card action.
    const wasteAssessmentCard = page.getByRole('region', {
      name: 'Waste assessment area summary',
    });
    await wasteAssessmentCard.getByRole('button', { name: 'Go to area calculator' }).click();
    await expect(page.getByRole('tab', { name: 'Area calculator' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    const areaPanel = page.getByRole('tabpanel', { name: 'Area calculator' });
    await expect(areaPanel).toBeVisible();

    // Add a road row: the row count goes from none to one.
    const roadNameInputs = areaPanel.getByRole('textbox', {
      name: 'Road name for section of road assessed',
    });
    await expect(roadNameInputs).toHaveCount(0);
    await expect(areaPanel.getByText('0 of 0 items')).toBeVisible();

    await areaPanel.getByRole('button', { name: 'Add road section' }).click();
    await expect(roadNameInputs).toHaveCount(1);
    await expect(areaPanel.getByText('1–1 of 1 items')).toBeVisible();

    // Delete it: the row count goes back to none.
    await areaPanel.getByRole('button', { name: 'Delete' }).click();
    await expect(roadNameInputs).toHaveCount(0);
    await expect(areaPanel.getByText('0 of 0 items')).toBeVisible();
    await expect(areaPanel.getByText('No road sections yet.')).toBeVisible();

    // The total stays the server total (road rows do not change block rows) and
    // is always qualified as advisory.
    await expect(areaPanel.getByText('Advisory')).toBeVisible();
    await expect(areaPanel.getByTestId('card-item-content-area-calculator-total')).toHaveText(
      '1.23',
    );
  });

  test('fetches and exposes district average criteria code options on block details', async ({
    page,
  }) => {
    test.skip(
      test.info().project.metadata.userType === 'bceid',
      'This scenario is validated on IDIR to avoid BCeID role-rule redirects.',
    );

    const districtAverageCriteriaRequests: string[] = [];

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
    await mockApiResponses(page, 'codes/harvest-statuses*', 200, 'application/json', [
      { code: 'COM', description: 'Complete' },
    ]);
    await mockApiResponses(page, 'codes/maturity-types', 200, 'application/json', [
      { code: 'IM', description: 'Immature' },
    ]);
    await mockApi(page, 'codes/district-average-criteria*', async (route) => {
      districtAverageCriteriaRequests.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            code: '1',
            description:
              'Forestry Licence to Cut with a volume limit of 2,000 m3 or less, written in the licence agreement.',
            areas: [],
          },
          { code: '7', description: 'A cutblock smaller than 2.0 ha.', areas: [] },
        ]),
      });
    });

    await page.goto(ROUTE_PATH);
    await page.waitForLoadState('domcontentloaded');

    await expect(
      page.getByRole('heading', { level: 1, name: `Block ID ${BLOCK_ID}` }),
    ).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'District average criteria' })).toBeVisible();

    await expect.poll(() => districtAverageCriteriaRequests.length).toBeGreaterThan(0);
    expect(districtAverageCriteriaRequests[0]).toContain('/api/codes/district-average-criteria');
  });
});
