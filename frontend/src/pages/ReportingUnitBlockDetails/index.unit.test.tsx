import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DateTime } from 'luxon';
import { act as reactAct, useReducer } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PILE_BURN_QUESTION } from '@/components/waste/ReportingUnits/BlockDetailsTab/cards/AdditionalRequirementsCard';
import {
  useBlockDetailsQuery,
  useDistrictAverageCriteriaCodesQuery,
  useHarvestStatusCodesQuery,
  useMaturityTypeCodesQuery,
  useReportingUnitDetailsQuery,
} from '@/config/react-query/hooks';
import { renderWithApp } from '@/config/tests/renderWithApp';
import { SKELETON_DELAY_MS } from '@/hooks/useDelayedFlag';
import { sendEvent } from '@/hooks/useNotificationEvents/eventHandler';

import ReportingUnitBlockDetailsPage, { resolveSelectedTabIndex } from './index';

// ── Mutable state used by the module mocks ─────────────────────────────────────

const EVENT_TARGET = 'reporting-unit-block-details';
const mockRefetch = vi.fn();
const mockBlockRefetch = vi.fn();
const mockNavigate = vi.fn();
let mockParams: Record<string, string> = { ruId: '468', blockId: '12' };

// ── Module mocks ───────────────────────────────────────────────────────────────

vi.mock('@/config/react-query/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/config/react-query/hooks')>();
  return {
    ...actual,
    useReportingUnitDetailsQuery: vi.fn(),
    useBlockDetailsQuery: vi.fn(),
    useDistrictAverageCriteriaCodesQuery: vi.fn(),
    useHarvestStatusCodesQuery: vi.fn(),
    useMaturityTypeCodesQuery: vi.fn(),
  };
});

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    useParams: () => mockParams,
    useNavigate: () => mockNavigate,
  };
});

// ── Helpers ────────────────────────────────────────────────────────────────────

const defaultData = {
  id: 468,
  client: { code: '00002022', description: 'Canadian Forest Products Ltd.' },
  clientStatus: { code: 'ACT', description: 'Active' },
  grade: { code: 'IN', description: 'Interior' },
  sampling: { code: 'DA', description: 'District Average' },
  district: { code: 'DKM', description: 'Coast Mountains District' },
};

const defaultBlockData = {
  id: 12,
  reportingUnitId: 468,
  blockType: 'DISTRICT_AVERAGE',
  draft: true,
  plcDate: '2026-01-15',
  revision: 0,
  isLegacy: false,
  licenseNumber: 'A00123',
  cuttingPermit: '75',
  timberMark: '75/1AD',
  secondaryTimberMarks: [{ mark: 'RT0001' }],
  updatedAt: '2026-01-15T10:30:00Z',
};

type QueryResult = Partial<ReturnType<typeof useReportingUnitDetailsQuery>>;
type BlockQueryResult = Partial<ReturnType<typeof useBlockDetailsQuery>>;

function mockQuery(result: QueryResult) {
  vi.mocked(useReportingUnitDetailsQuery).mockReturnValue({
    data: undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: mockRefetch,
    ...result,
  } as ReturnType<typeof useReportingUnitDetailsQuery>);
}

function mockBlockQuery(result: BlockQueryResult) {
  vi.mocked(useBlockDetailsQuery).mockReturnValue({
    data: undefined,
    isLoading: false,
    isError: false,
    refetch: mockBlockRefetch,
    ...result,
  } as ReturnType<typeof useBlockDetailsQuery>);
}

function mockCodeQueries() {
  vi.mocked(useHarvestStatusCodesQuery).mockReturnValue({
    data: [
      { code: 'COM', description: 'Complete' },
      { code: 'INC', description: 'Incomplete' },
    ],
  } as ReturnType<typeof useHarvestStatusCodesQuery>);
  vi.mocked(useMaturityTypeCodesQuery).mockReturnValue({
    data: [{ code: 'IM', description: 'Immature' }],
  } as ReturnType<typeof useMaturityTypeCodesQuery>);
  vi.mocked(useDistrictAverageCriteriaCodesQuery).mockReturnValue({
    data: [{ code: '1', description: 'Criterion 1', areas: [] }],
  } as ReturnType<typeof useDistrictAverageCriteriaCodesQuery>);
}

/**
 * Renders the page and flushes the in-memory router's initial load so the
 * route component is mounted before assertions run.
 *
 * @returns The Testing Library render result.
 */
async function renderPage() {
  const result = renderWithApp(<ReportingUnitBlockDetailsPage />);
  await act(async () => {
    await Promise.resolve();
  });
  return result;
}

/**
 * Finds the page's inline notification alert.
 *
 * Carbon `TextInput` mounts an empty `role="alert"` live region for every
 * rendered field, so the notification is identified by its text rather than by
 * the number of alerts on the page.
 *
 * @param text - Substring the notification must contain.
 * @returns The matching alert, or `undefined` when none carries the text.
 */
async function findNotificationAlert(text: string) {
  const alerts = await screen.findAllByRole('alert');
  return alerts.find((alert) => alert.textContent?.includes(text));
}

/**
 * Renders the page and opens the Area calculator tab.
 *
 * @returns The user-event instance and the visible Area calculator panel.
 */
async function openAreaCalculatorTab() {
  const user = userEvent.setup();
  await renderPage();
  await user.click(screen.getByRole('button', { name: 'Go to area calculator' }));
  return { user, panel: screen.getByRole('tabpanel', { name: 'Area calculator' }) };
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe('ReportingUnitBlockDetailsPage', () => {
  beforeEach(() => {
    mockParams = { ruId: '468', blockId: '12' };
    mockQuery({ data: defaultData });
    mockBlockQuery({ data: defaultBlockData });
    mockCodeQueries();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('page banner', () => {
    it('shouldRenderTitleAndSubtitle_fromRouteParams', async () => {
      await renderPage();

      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Block ID 12');
      expect(screen.getByText('View block details')).toBeTruthy();
    });

    it('shouldRenderBreadcrumb_withReportingUnitAndBlockEntries', async () => {
      await renderPage();

      expect(screen.getByText('Reporting unit 468')).toBeTruthy();
      expect(screen.getByText('Block 12')).toBeTruthy();
    });

    it('shouldTriggerNavigation_whenBreadcrumbCrumbIsClicked', async () => {
      const user = userEvent.setup();
      await renderPage();

      await user.click(screen.getByText('Reporting unit 468'));
      expect(mockNavigate).toHaveBeenCalledWith({ href: '/reporting-units/468' });

      await user.click(screen.getByText('Block 12'));
      expect(mockNavigate).toHaveBeenCalledWith({ href: '/reporting-units/468/12' });
    });

    it('shouldMoveFocusToHeading_onLoad', async () => {
      await renderPage();

      const heading = screen.getByRole('heading', { level: 1 });
      // eslint-disable-next-line testing-library/no-node-access -- focus assertion requires document.activeElement
      expect(document.activeElement).toBe(heading);
      expect(heading.getAttribute('tabindex')).toBe('-1');
    });
  });

  describe('summary card', () => {
    it('shouldRenderSummaryHeading', async () => {
      await renderPage();

      expect(
        screen.getByRole('heading', { level: 2, name: 'Reporting unit summary' }),
      ).toBeTruthy();
    });

    it('shouldRenderReadOnlyValues', async () => {
      await renderPage();

      expect(screen.getByTestId('card-item-content-client-name').textContent).toBe(
        'Canadian Forest Products Ltd.',
      );
      expect(screen.getByTestId('card-item-content-client-id').textContent).toBe('00002022');
      expect(screen.getByTestId('card-item-content-district').textContent).toBe(
        'DKM - Coast Mountains District',
      );
      expect(screen.getByTestId('card-item-content-grades').textContent).toBe('Interior');
      expect(screen.getByTestId('card-item-content-sampling-option').textContent).toBe(
        'DA - District Average',
      );
      expect(screen.getByTestId('card-item-content-licence-no.').textContent).toBe('A00123');
      expect(screen.getByTestId('card-item-content-cutting-permit').textContent).toBe('75');
      expect(screen.getByTestId('card-item-content-timber-mark').textContent).toBe('75/1AD');
      expect(screen.getByTestId('card-item-content-secondary-mark').textContent).toBe('RT0001');
      expect(screen.getByTestId('card-item-content-survey-date').textContent).toBe('-');
      expect(screen.getByTestId('card-item-content-fta-status').textContent).toBe('-');
      expect(screen.getByTestId('card-item-content-last-updated').textContent).toBe(
        DateTime.fromISO('2026-01-15T10:30:00Z').toFormat('DD'),
      );
      expect(screen.queryByText('Created on')).toBeNull();
    });

    it('shouldRenderNoEditableInputs', async () => {
      await renderPage();

      expect(screen.queryByRole('textbox', { name: 'Client name' })).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Client ID' })).toBeNull();
      expect(screen.queryByRole('button', { name: /edit/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
    });
  });

  describe('loading state', () => {
    it('shouldNotRenderSkeleton_beforeDelayElapses', async () => {
      vi.useFakeTimers();
      mockQuery({ data: undefined, isLoading: true });

      await renderPage();

      expect(screen.queryByTestId('block-details-skeleton')).toBeNull();
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    });

    it('shouldRenderSkeleton_afterDelayElapses', async () => {
      vi.useFakeTimers();
      mockQuery({ data: undefined, isLoading: true });

      await renderPage();

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      expect(screen.getByTestId('block-details-skeleton')).toBeTruthy();
    });

    it('shouldRenderProgressIndicatorSkeleton_whenRuIsFetching', async () => {
      mockQuery({ data: defaultData, isFetching: true });
      await renderPage();

      // eslint-disable-next-line testing-library/no-node-access -- Carbon skeleton exposes no queryable role
      expect(document.querySelector('.cds--skeleton')).toBeTruthy();
    });
  });

  describe('reporting-unit summary error', () => {
    beforeEach(() => {
      mockQuery({ data: undefined, isError: true });
    });

    it('shouldRenderSummaryUnavailable_withoutBlockNotFound', async () => {
      await renderPage();

      expect(screen.getByText('Reporting unit summary unavailable')).toBeTruthy();
      expect(screen.queryByText('Reporting Unit Block not found')).toBeNull();
      expect(screen.getByTestId('rublock-banner')).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Block ID 12');
    });

    it('shouldRenderAlert_whenErrorNotificationIsDispatched', async () => {
      await renderPage();

      act(() => {
        sendEvent({
          title: 'Reporting Unit Block not found',
          description: 'The reporting unit could not be loaded.',
          eventType: 'error',
          displayMode: 'inline',
          eventTarget: EVENT_TARGET,
        });
      });

      expect(await findNotificationAlert('The reporting unit could not be loaded.')).toBeTruthy();
    });

    it('shouldNotOfferRetry_whenOnlyTheRuQueryFails', async () => {
      await renderPage();

      expect(screen.queryByTestId('rublock-retry')).toBeNull();
    });

    it('shouldKeepAlert_whenErrorArrivesWhileTheBlockQueryIsStillLoading', async () => {
      mockQuery({ data: undefined, isError: true });
      mockBlockQuery({ data: undefined, isLoading: true });

      let forceRerender = () => {};
      const Harness = () => {
        const [, rerender] = useReducer((count: number) => count + 1, 0);
        forceRerender = rerender;
        return <ReportingUnitBlockDetailsPage />;
      };

      await renderWithApp(<Harness />);
      await act(async () => {
        await Promise.resolve();
      });

      act(() => {
        sendEvent({
          title: 'Internal Server Error',
          description: 'An unexpected error occurred.',
          eventType: 'error',
          displayMode: 'inline',
          eventTarget: EVENT_TARGET,
        });
      });

      expect(await findNotificationAlert('Internal Server Error')).toBeTruthy();

      reactAct(() => {
        mockBlockQuery({ data: defaultBlockData });
        forceRerender();
      });

      expect(await findNotificationAlert('Internal Server Error')).toBeTruthy();
    });
  });

  describe('block not found error', () => {
    beforeEach(() => {
      mockBlockQuery({ data: undefined, isError: true });
    });

    it('shouldRenderErrorTitle_andNotificationRegion', async () => {
      await renderPage();

      expect(screen.getByText('Reporting Unit Block not found')).toBeTruthy();
      expect(
        screen.getByText('Required data is missing or an error occurred while loading.'),
      ).toBeTruthy();
    });

    it('shouldCallRefetch_whenRetryIsClicked', async () => {
      const user = userEvent.setup();

      await renderPage();
      await user.click(screen.getByTestId('rublock-retry'));

      expect(mockRefetch).toHaveBeenCalledTimes(1);
    });

    it('shouldNavigateToReportingUnit_whenBackIsClicked', async () => {
      const user = userEvent.setup();

      await renderPage();
      await user.click(screen.getByRole('button', { name: 'Back' }));

      expect(mockNavigate).toHaveBeenCalledWith({
        to: '/reporting-units/$ruId',
        params: { ruId: '468' },
      });
    });
  });

  describe('block details query', () => {
    it('shouldRenderBannerAndSummaryOnHappyPath', async () => {
      await renderPage();

      expect(screen.getByTestId('rublock-banner')).toBeTruthy();
      expect(
        screen.getByRole('heading', { level: 2, name: 'Reporting unit summary' }),
      ).toBeTruthy();
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Block ID 12');
      expect(screen.queryByTestId('legacy-data-tag')).toBeNull();
    });

    it('shouldRenderErrorState_whenBlockIsNotFound', async () => {
      mockBlockQuery({ data: undefined, isError: true });

      await renderPage();

      expect(screen.getByText('Reporting Unit Block not found')).toBeTruthy();
      expect(
        screen.getByText('Required data is missing or an error occurred while loading.'),
      ).toBeTruthy();
      expect(screen.queryByTestId('rublock-banner')).toBeNull();
      expect(
        screen.queryByRole('heading', { level: 2, name: 'Reporting unit summary' }),
      ).toBeNull();
      expect(screen.queryByRole('tab', { name: 'Block details' })).toBeNull();
    });

    it('shouldEnableLegacyTag_whenBlockApiReportsLegacy', async () => {
      mockBlockQuery({ data: { ...defaultBlockData, isLegacy: true } });

      await renderPage();

      expect(screen.getByTestId('legacy-data-tag')).toBeTruthy();
    });

    it('shouldDisableLegacyTag_whenBlockApiReportsNotLegacy', async () => {
      mockQuery({ data: { ...defaultData, isLegacy: true } });
      mockBlockQuery({ data: { ...defaultBlockData, isLegacy: false } });

      await renderPage();

      expect(screen.queryByTestId('legacy-data-tag')).toBeNull();
    });
  });

  describe('submission sections', () => {
    it('shouldRenderProgressSteps', async () => {
      await renderPage();

      expect(screen.getByText('Step 1')).toBeTruthy();
      expect(screen.getByText('Step 2')).toBeTruthy();
      expect(screen.getByText('Step 3')).toBeTruthy();
    });

    it('shouldRenderSubmissionProgressLabelAsARealHeading', async () => {
      await renderPage();

      // The label is markup, not CSS `content`, so assistive technology and
      // text search can reach it.
      expect(screen.getByRole('heading', { level: 2, name: 'Submission progress' })).toBeTruthy();
    });

    it('shouldRenderTabsWithBlockDetailsSelectedByDefault', async () => {
      await renderPage();

      expect(screen.getByRole('tab', { name: 'Block details' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Area calculator' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Waste volumes' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Attachments' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Endorsement' })).toBeTruthy();
      expect(screen.getByLabelText('Submission details')).toBeTruthy();
    });

    it('shouldRenderSubmissionDetailsContent_forInteriorAndCoastGrades', async () => {
      const { unmount } = await renderPage();
      expect(screen.getByLabelText('Submission details')).toBeTruthy();
      unmount();

      mockQuery({ data: { ...defaultData, grade: { code: 'CO', description: 'Coast' } } });
      await renderPage();
      expect(screen.getByLabelText('Submission details')).toBeTruthy();
    });

    it('shouldRenderPageInReadOnlyMode_whenBlockIsLegacy', async () => {
      mockBlockQuery({ data: { ...defaultBlockData, isLegacy: true } });
      await renderPage();

      expect(screen.getByLabelText('Submission details')).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Block details' })).toBeTruthy();
    });

    it('shouldRenderAreaCalculatorInReadOnlyMode_whenBlockIsSubmittedEvenIfDraft', async () => {
      const user = userEvent.setup();
      mockBlockQuery({ data: { ...defaultBlockData, state: 'SUBMITTED', draft: true } });
      await renderPage();

      await user.click(screen.getByRole('button', { name: 'Go to area calculator' }));

      // Carbon mounts every TabPanel and only hides the inactive ones, so a
      // global text query would pass even when the panel is hidden. getByRole
      // ignores hidden panels; scoping to the visible one proves the tab is
      // actually shown and renders read-only mode for a SUBMITTED block.
      const areaPanel = screen.getByRole('tabpanel', { name: 'Area calculator' });
      expect(areaPanel.hasAttribute('hidden')).toBe(false);
      // Row 8 removed the mode tag; read-only is proven by absence of editable controls.
      expect(within(areaPanel).queryByRole('textbox')).toBeNull();
      expect(within(areaPanel).queryByRole('button', { name: 'Add road section' })).toBeNull();
    });
  });

  describe('block details tab navigation (S7)', () => {
    it('shouldSwitchTabs_viaSummaryCardActionsAndManualTabSelection', async () => {
      const user = userEvent.setup();
      await renderPage();

      await user.click(screen.getByRole('button', { name: 'Go to area calculator' }));
      expect(
        screen.getByRole('tab', { name: 'Area calculator' }).getAttribute('aria-selected'),
      ).toBe('true');
      // Row 8: duplicate tab heading removed; card titles are rendered inside the tab.

      await user.click(screen.getByRole('tab', { name: 'Block details' }));
      await user.click(screen.getByRole('button', { name: 'View volume details' }));
      expect(screen.getByRole('tab', { name: 'Waste volumes' }).getAttribute('aria-selected')).toBe(
        'true',
      );
      expect(screen.getByText('Waste volumes content')).toBeTruthy();

      await user.click(screen.getByRole('tab', { name: 'Attachments' }));
      expect(screen.getByText('Attachments content')).toBeTruthy();
    });
  });

  describe('area calculator tab assembly and advisory total', () => {
    const blockDataWithTotal = {
      ...defaultBlockData,
      wasteAssessmentAreaSummary: {
        primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: 1.5 },
        secondary: [{ timberMarkId: 'TM-SECONDARY', netWasteAreaHa: 2 }],
        totalNetWasteAreaHa: 99,
      },
    };

    it('shouldRenderBlockRoadAndTotalSections_inDesignOrder', async () => {
      const { panel } = await openAreaCalculatorTab();

      expect(
        within(panel)
          .getAllByRole('heading', { level: 2 })
          .map((heading) => heading.textContent)
          .filter((name) => name === 'Block area details' || name === 'Road area details'),
      ).toEqual(['Block area details', 'Road area details']);
      expect(within(panel).getByTestId('area-calculator-total').textContent).toContain(
        'Total net waste area:',
      );
    });

    it('shouldRenderBothHelperCopies_andNoFooterInsideTheTab', async () => {
      const { panel } = await openAreaCalculatorTab();

      expect(
        within(panel).getByText('Complete all fields and click Save before leaving this tab'),
      ).toBeTruthy();
      expect(
        within(panel).getByText(
          'Use the Road Lengths and Areas table to enter average road surface widths and section lengths',
        ),
      ).toBeTruthy();

      // The page action row wins: no duplicate Back/Next/Save/Submit footer.
      expect(within(panel).queryByRole('button', { name: /^(back|next)$/i })).toBeNull();
      expect(within(panel).queryByRole('button', { name: 'Save' })).toBeNull();
      expect(within(panel).queryByRole('button', { name: 'Submit' })).toBeNull();
      expect(screen.getAllByRole('button', { name: 'Save' })).toHaveLength(1);
      expect(screen.getAllByRole('button', { name: 'Submit' })).toHaveLength(1);
    });

    it('shouldShowTheServerTotal_onLoad', async () => {
      mockBlockQuery({ data: blockDataWithTotal });

      const { panel } = await openAreaCalculatorTab();

      expect(within(panel).getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 99 ha',
      );
    });

    it('shouldRecomputeFromRowNetWasteValues_afterAnEdit', async () => {
      mockBlockQuery({ data: blockDataWithTotal });

      const { user, panel } = await openAreaCalculatorTab();

      // Figma 174:35593 renders net waste area read-only, so it is not an input.
      expect(within(panel).queryByRole('textbox', { name: 'Net waste area (ha)' })).toBeNull();

      // Any row edit makes the rows diverge, and the total then sums the seeded
      // per-mark values (1.5 + 2), including the secondary mark the card omits.
      await user.type(
        within(panel).getByRole('textbox', { name: 'Starting area from FTA (ha)' }),
        '5',
      );

      expect(within(panel).getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 3.5 ha',
      );
    });

    it('shouldRoundTheRecomputedTotal_toThreeDecimals', async () => {
      mockBlockQuery({
        data: {
          ...defaultBlockData,
          wasteAssessmentAreaSummary: {
            primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: 0.1 },
            secondary: [{ timberMarkId: 'TM-SECONDARY', netWasteAreaHa: 0.2 }],
            totalNetWasteAreaHa: 0.3,
          },
        },
      });

      const { user, panel } = await openAreaCalculatorTab();
      await user.type(
        within(panel).getAllByRole('textbox', { name: 'Starting area from FTA (ha)' })[0],
        '5',
      );

      expect(within(panel).getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 0.3 ha',
      );
    });

    it('shouldShowZero_whenTheServerTotalIsZero', async () => {
      mockBlockQuery({
        data: {
          ...defaultBlockData,
          wasteAssessmentAreaSummary: {
            primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: 0 },
            totalNetWasteAreaHa: 0,
          },
        },
      });

      const { panel } = await openAreaCalculatorTab();

      // Zero is a real total, never rendered as absent.
      expect(within(panel).getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 0 ha',
      );
    });

    it('shouldRenderDash_whenTheServerTotalIsAbsent', async () => {
      mockBlockQuery({
        data: {
          ...defaultBlockData,
          wasteAssessmentAreaSummary: {
            primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: 1.5 },
            totalNetWasteAreaHa: null,
          },
        },
      });

      const { panel } = await openAreaCalculatorTab();

      expect(within(panel).getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: - ha',
      );
    });

    it('shouldReseedTheAreaCalculator_whenTheRouteMovesToAnotherBlock', async () => {
      const user = userEvent.setup();
      mockBlockQuery({
        data: {
          ...defaultBlockData,
          wasteAssessmentAreaSummary: {
            primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: 1.5 },
            totalNetWasteAreaHa: 99,
          },
        },
      });
      await renderPage();
      await user.click(screen.getByRole('button', { name: 'Go to area calculator' }));

      const startingArea = screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' });
      await user.type(startingArea, '5');
      expect((startingArea as HTMLInputElement).value).toBe('5');

      // Block 13 renders in the same page instance; the tab is keyed per block,
      // so it remounts and reseeds from the new model instead of keeping the edit.
      mockParams = { ruId: '468', blockId: '13' };
      mockBlockQuery({
        data: {
          ...defaultBlockData,
          id: 13,
          wasteAssessmentAreaSummary: {
            primary: { timberMarkId: 'TM-OTHER', netWasteAreaHa: 7 },
            totalNetWasteAreaHa: 8,
          },
        },
      });
      await user.click(screen.getByRole('tab', { name: 'Attachments' }));
      await user.click(screen.getByRole('tab', { name: 'Area calculator' }));

      expect(
        (screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' }) as HTMLInputElement)
          .value,
      ).toBe('');
      expect(screen.getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 8 ha',
      );
    });

    it('shouldRenderDash_whenARecomputedRowHasNoNetWasteValue', async () => {
      mockBlockQuery({
        data: {
          ...defaultBlockData,
          wasteAssessmentAreaSummary: {
            primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: 1.5 },
            secondary: [{ timberMarkId: 'TM-SECONDARY', netWasteAreaHa: null }],
            totalNetWasteAreaHa: 1.23,
          },
        },
      });

      const { user, panel } = await openAreaCalculatorTab();
      expect(within(panel).getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 1.23 ha',
      );

      // Any edit switches to the frontend sum; an empty row value is never
      // coerced to 0, so the total becomes unavailable.
      await user.type(
        within(panel).getAllByRole('textbox', { name: 'Starting area from FTA (ha)' })[0],
        '5',
      );

      expect(within(panel).getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: - ha',
      );
    });
  });

  describe('selected tab clamp', () => {
    it.each([
      [0, 0],
      [2, 2],
      [4, 4],
      [5, 0],
      [99, 0],
      [-1, 0],
      [1.5, 0],
      [Number.NaN, 0],
    ])('resolveSelectedTabIndex(%s, 5) -> %s', (index, expected) => {
      expect(resolveSelectedTabIndex(index, 5)).toBe(expected);
    });
  });

  describe('card-local state across blocks', () => {
    it('shouldResetAdditionalRequirementsAnswers_whenRouteMovesToAnotherBlockWithoutRemount', async () => {
      const user = userEvent.setup();
      await renderPage();

      await user.click(screen.getByRole('switch', { name: PILE_BURN_QUESTION }));
      expect(
        screen.getByRole('switch', { name: PILE_BURN_QUESTION }).getAttribute('aria-checked'),
      ).toBe('true');

      // Block 13 is cached, so the route change renders without a loading state and the
      // page instance stays mounted. Tab changes re-render the page with the new params.
      mockParams = { ruId: '468', blockId: '13' };
      await user.click(screen.getByRole('tab', { name: 'Attachments' }));
      await user.click(screen.getByRole('tab', { name: 'Block details' }));

      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Block ID 13');
      expect(
        screen.getByRole('switch', { name: PILE_BURN_QUESTION }).getAttribute('aria-checked'),
      ).toBe('false');
    });
  });

  describe('success actions', () => {
    it('shouldNavigateToReportingUnit_whenSaveIsClicked', async () => {
      const user = userEvent.setup();

      await renderPage();
      await user.click(screen.getByRole('button', { name: 'Save' }));

      expect(mockNavigate).toHaveBeenCalledWith({
        to: '/reporting-units/$ruId',
        params: { ruId: '468' },
      });
    });

    it('shouldNavigateToReportingUnit_whenSubmitIsClicked', async () => {
      const user = userEvent.setup();

      await renderPage();
      await user.click(screen.getByRole('button', { name: 'Submit' }));

      expect(mockNavigate).toHaveBeenCalledWith({
        to: '/reporting-units/$ruId',
        params: { ruId: '468' },
      });
    });
  });

  describe('query wiring', () => {
    it('shouldQueryWithRouteParam_andNotificationTarget', async () => {
      await renderPage();

      await waitFor(() =>
        expect(vi.mocked(useReportingUnitDetailsQuery)).toHaveBeenCalledWith(468, {
          notificationTarget: EVENT_TARGET,
        }),
      );
    });

    it('shouldQueryBlockDetailsWithRouteParams_andNotificationTarget', async () => {
      await renderPage();

      await waitFor(() =>
        expect(vi.mocked(useBlockDetailsQuery)).toHaveBeenCalledWith(468, 12, {
          notificationTarget: EVENT_TARGET,
        }),
      );
    });

    it('shouldFetchHarvestStatusCodesWithReportingUnitAndBlockContext', async () => {
      await renderPage();

      await waitFor(() =>
        expect(vi.mocked(useHarvestStatusCodesQuery)).toHaveBeenCalledWith(
          { reportingUnitId: 468, blockId: 12 },
          { notificationTarget: EVENT_TARGET },
        ),
      );
    });

    it('shouldFetchMaturityTypeCodesWithNotificationTarget', async () => {
      await renderPage();

      await waitFor(() =>
        expect(vi.mocked(useMaturityTypeCodesQuery)).toHaveBeenCalledWith({
          notificationTarget: EVENT_TARGET,
        }),
      );
    });

    it('shouldFetchDistrictAverageCriteriaCodesWithNotificationTarget', async () => {
      await renderPage();

      await waitFor(() =>
        expect(vi.mocked(useDistrictAverageCriteriaCodesQuery)).toHaveBeenCalledWith({
          notificationTarget: EVENT_TARGET,
        }),
      );
    });

    it('shouldRefetchBothQueries_whenRetryIsClicked', async () => {
      const user = userEvent.setup();
      mockBlockQuery({ data: undefined, isError: true });

      await renderPage();
      await user.click(screen.getByTestId('rublock-retry'));

      expect(mockRefetch).toHaveBeenCalledTimes(1);
      expect(mockBlockRefetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('district average volumes summary', () => {
    const blockDataWithSummaries = {
      ...defaultBlockData,
      wasteAssessmentAreaSummary: {
        primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: null },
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
          {
            populationType: 'Landed',
            wasteType: 'Roadside',
            harvestMethodCode: null,
            assessmentMethod: 'Ocular Estimate',
            wasteLevel: 'Stratum',
            netWasteAreaHa: 3,
            totalBillableVolumeM3: null,
            totalCutControlVolumeM3: null,
          },
        ],
        totals: { totalBillableVolumeM3: 12, totalCutControlVolumeM3: 34 },
      },
    };

    beforeEach(() => {
      mockBlockQuery({ data: blockDataWithSummaries });
    });

    it('shouldRenderSuppliedHarvestMethod_andTotals_fromBlockData', async () => {
      await renderPage();

      // The supplied method resolves through the derived options instead of
      // rendering as an empty "Select one" dropdown.
      expect(screen.getByText('Ground Skid')).toBeTruthy();
      expect(
        within(screen.getByRole('region', { name: 'Waste assessment area summary' })).getByText(
          'TM-SEC',
        ),
      ).toBeTruthy();

      // Totals pass through exactly as supplied.
      const volumesCard = screen.getByRole('region', {
        name: 'District average volumes summary',
      });
      expect(within(volumesCard).getByText('12')).toBeTruthy();
      expect(within(volumesCard).getByText('34')).toBeTruthy();
    });

    it('shouldApplyHarvestMethodLocally_whenDropdownChanges', async () => {
      const user = userEvent.setup();

      await renderPage();
      await user.click(
        screen.getByRole('combobox', { name: 'Harvest method for Landed, Roadside' }),
      );
      await user.click(
        within(
          screen.getByRole('listbox', { name: 'Harvest method for Landed, Roadside' }),
        ).getByText('Ground Skid'),
      );

      // Once a value is chosen Carbon keeps the combobox role and exposes the
      // selection through the toggle's title/label.
      const landedToggle = screen.getByRole('combobox', {
        name: 'Harvest method for Landed, Roadside',
      });
      expect(landedToggle.getAttribute('title')).toBe('Ground Skid');
      const volumesCard = screen.getByRole('region', {
        name: 'District average volumes summary',
      });
      expect(within(volumesCard).getByText('12')).toBeTruthy();
      expect(within(volumesCard).getByText('34')).toBeTruthy();
    });

    it('shouldResetLocalHarvestEdits_whenRouteParamsChange', async () => {
      const user = userEvent.setup();

      const { unmount } = await renderPage();
      await user.click(
        screen.getByRole('combobox', { name: 'Harvest method for Landed, Roadside' }),
      );
      await user.click(
        within(
          screen.getByRole('listbox', { name: 'Harvest method for Landed, Roadside' }),
        ).getByText('Ground Skid'),
      );
      expect(
        screen
          .getByRole('combobox', { name: 'Harvest method for Landed, Roadside' })
          .getAttribute('title'),
      ).toBe('Ground Skid');

      // A different block's page mount starts from the supplied rows: no local
      // edit can leak across blocks.
      unmount();
      mockParams = { ruId: '999', blockId: '99' };
      mockBlockQuery({
        data: {
          ...blockDataWithSummaries,
          districtAverageVolumesSummary: {
            ...blockDataWithSummaries.districtAverageVolumesSummary,
            rows: [
              {
                populationType: 'Landed',
                wasteType: 'Roadside',
                harvestMethodCode: null,
                assessmentMethod: 'Ocular Estimate',
                wasteLevel: 'Stratum',
                netWasteAreaHa: 3,
                totalBillableVolumeM3: null,
                totalCutControlVolumeM3: null,
              },
            ],
          },
        },
      });

      await renderPage();
      expect(
        (
          screen.getByRole('combobox', {
            name: 'Harvest method for Landed, Roadside',
          }) as HTMLInputElement
        ).value,
      ).toBe('');
    });
  });
});
