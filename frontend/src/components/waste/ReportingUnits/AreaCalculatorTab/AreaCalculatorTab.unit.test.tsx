import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { PreferenceProvider } from '@/context/preference/PreferenceProvider';

import AreaCalculatorTab, { buildAreaCalculatorModel } from './index';

import type { AreaCalculatorModel, BlockAreaRow, RoadSectionRow } from './types';

/**
 * Renders the tab inside the providers the road sections table needs.
 *
 * `TableResource` reads the saved column set through `usePreference`, so the tab
 * cannot mount without `PreferenceProvider`, which itself issues a query.
 *
 * @param ui - The tab element.
 * @returns The Testing Library render result.
 */
const renderTab = (ui: ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const withProviders = (element: ReactElement) => (
    <QueryClientProvider client={queryClient}>
      <PreferenceProvider>{element}</PreferenceProvider>
    </QueryClientProvider>
  );

  const result = render(withProviders(ui));

  return {
    ...result,
    // Re-rendering the bare element would drop the providers, so re-wrap it and
    // keep the same QueryClient to avoid resetting cached state mid-test.
    rerenderTab: (element: ReactElement) => result.rerender(withProviders(element)),
  };
};

const emptyModel: AreaCalculatorModel = {
  blockRows: [],
  roadSections: [],
  roadWidths: {
    averageBuiltRoadSurfaceWidthM: '',
    totalExternalRoadRowWidthM: '',
    totalInternalRoadPermitRowWidthM: '',
  },
  mode: 'form',
};

/**
 * Builds a complete block area row with every optional field empty.
 *
 * @param overrides - Row fields to replace.
 * @returns A block area row.
 */
const makeBlockRow = (overrides: Partial<BlockAreaRow> = {}): BlockAreaRow => ({
  id: 'row-1',
  blockMarkSequenceNo: 1,
  markLabel: '75/1AD',
  source: 'MANUAL',
  startingAreaHa: '',
  netWasteAreaHa: '',
  warnings: [],
  ...overrides,
});

/**
 * Builds a complete road section row with every field empty.
 *
 * @param overrides - Row fields to replace.
 * @returns A road section row.
 */
const makeRoadSection = (overrides: Partial<RoadSectionRow> = {}): RoadSectionRow => ({
  id: 'road-1',
  roadName: '',
  accountedForInStartingArea: '',
  cuttingAuthorityMarkSequenceNo: '',
  sectionStartM: '',
  sectionEndM: '',
  oneSidedOrTwoSided: '',
  roadSurfaceStatus: '',
  ...overrides,
});

describe('resolveAreaCalculatorMode (mode matrix)', () => {
  it.each([
    ['DRAFT', true, false, 'form'],
    ['REJECTED', true, false, 'form'],
    ['REJECTED', false, false, 'form'],
    ['SUBMITTED', true, false, 'read-only'],
    ['SUBMITTED', false, false, 'read-only'],
    ['submitted', true, false, 'read-only'],
    ['APPROVED', true, false, 'read-only'],
    ['CANCELLED', true, false, 'read-only'],
    ['SOMETHING_NEW', true, false, 'read-only'],
    ['DRAFT', true, true, 'read-only'],
    [undefined, true, false, 'form'],
    [undefined, false, false, 'read-only'],
    [null, true, false, 'form'],
  ] as const)('state=%s draft=%s isLegacy=%s resolves %s', (state, draft, isLegacy, expected) => {
    const model = buildAreaCalculatorModel({
      state,
      draft,
      isLegacy,
      wasteAssessmentAreaSummary: null,
    });

    expect(model.mode).toBe(expected);
  });
});

describe('buildAreaCalculatorModel (block details adapter)', () => {
  it('maps prefilled marks to block rows without inventing values', () => {
    const model = buildAreaCalculatorModel({
      state: 'DRAFT',
      draft: true,
      isLegacy: false,
      wasteAssessmentAreaSummary: {
        primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: null },
        secondary: [{ timberMarkId: 'TM-SECONDARY', netWasteAreaHa: 1.23 }],
        totalNetWasteAreaHa: 1.23,
      },
    });

    expect(model.blockRows).toHaveLength(2);
    expect(model.blockRows[0]).toMatchObject({
      blockMarkSequenceNo: null,
      markLabel: 'TM-PRIMARY',
      source: 'FTA_PREFILL',
      startingAreaHa: '',
      netWasteAreaHa: null,
      warnings: [],
    });
    expect(model.blockRows[1]).toMatchObject({
      markLabel: 'TM-SECONDARY',
      netWasteAreaHa: '1.23',
    });
    expect(model.blockRows[0].id).not.toBe(model.blockRows[1].id);
  });

  it('keeps missing numbers as empty text or null, never 0', () => {
    const model = buildAreaCalculatorModel({
      state: 'DRAFT',
      draft: true,
      isLegacy: false,
      wasteAssessmentAreaSummary: {
        primary: { timberMarkId: undefined, netWasteAreaHa: undefined },
        // Required by the parsed DTO: `secondary` carries `.default([])`, so
        // `z.infer` resolves it as always present.
        secondary: [],
      },
    });

    expect(model.blockRows[0].startingAreaHa).toBe('');
    expect(model.blockRows[0].netWasteAreaHa).toBeNull();
    expect(model.blockRows[0].warnings).toHaveLength(1);
  });

  it('returns empty-safe defaults when there is no summary', () => {
    const model = buildAreaCalculatorModel({
      state: undefined,
      draft: true,
      isLegacy: false,
      wasteAssessmentAreaSummary: null,
    });

    expect(model.blockRows).toEqual([]);
    expect(model.roadSections).toEqual([]);
    expect(model.roadWidths).toEqual({
      averageBuiltRoadSurfaceWidthM: '',
      totalExternalRoadRowWidthM: '',
      totalInternalRoadPermitRowWidthM: '',
    });
  });
});

describe('AreaCalculatorTab', () => {
  it('renders an empty model without crashing', () => {
    renderTab(<AreaCalculatorTab model={emptyModel} />);

    // Row 8: no duplicate tab h2/mode tag; card titles render inside cards.
    expect(screen.queryByRole('heading', { level: 2, name: 'Area calculator' })).toBeNull();
    expect(screen.getByText('No block area rows yet.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Road area details' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Road lengths and areas' })).toBeTruthy();
    // TableResource short-circuits to its empty section when there are no rows,
    // so no table element is rendered at all.
    expect(screen.getByText('No results')).toBeTruthy();
    // Form mode renders the three road widths as read-only values: the frame
    // gives the table no width column, so nothing here accepts width input.
    expect(
      screen.getByTestId('card-item-content-road-width-averagebuiltroadsurfacewidthm'),
    ).toBeTruthy();
    expect(
      screen.getByTestId('card-item-content-road-width-totalexternalroadrowwidthm'),
    ).toBeTruthy();
    expect(
      screen.getByTestId('card-item-content-road-width-totalinternalroadpermitrowwidthm'),
    ).toBeTruthy();
  });

  it('shows read-only values without editable controls in read-only mode', () => {
    renderTab(<AreaCalculatorTab model={{ ...emptyModel, mode: 'read-only' }} />);

    expect(screen.queryByText('Editable')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
  });

  it('renders supplied rows through the block area details card, road table and widths', () => {
    renderTab(
      <AreaCalculatorTab
        model={{
          blockRows: [
            {
              id: 'row-1',
              blockMarkSequenceNo: 7,
              markLabel: '75/1AD',
              source: 'MANUAL',
              startingAreaHa: '10',
              areaHa: '9.5',
              roadPermitMark: 'RT0001',
              netWasteAreaHa: '9.5',
              warnings: ['Check area'],
            },
          ],
          roadSections: [
            {
              id: 'road-1',
              roadName: 'Main road',
              accountedForInStartingArea: 'Yes',
              cuttingAuthorityMarkSequenceNo: '1',
              sectionStartM: '0',
              sectionEndM: '120',
              oneSidedOrTwoSided: 'Two-sided',
              roadSurfaceStatus: 'Built',
            },
          ],
          roadWidths: {
            averageBuiltRoadSurfaceWidthM: '4.5',
            totalExternalRoadRowWidthM: '2',
            totalInternalRoadPermitRowWidthM: '1',
          },
          mode: 'read-only',
        }}
      />,
    );

    expect(screen.getByText('75/1AD')).toBeTruthy();
    expect(screen.getByText('9.5')).toBeTruthy();
    expect(screen.getByText('Check area')).toBeTruthy();
    expect(screen.getAllByText('Starting area from FTA (ha)').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Main road')).toBeTruthy();
    // End station and the derived total section length both read 120 (0 -> 120).
    expect(screen.getAllByText('120')).toHaveLength(2);
    expect(
      screen.getByTestId('card-item-content-road-width-averagebuiltroadsurfacewidthm').textContent,
    ).toBe('4.5');
    expect(
      screen.getByTestId('card-item-content-road-width-totalexternalroadrowwidthm').textContent,
    ).toBe('2');
    expect(
      screen.getByTestId('card-item-content-road-width-totalinternalroadpermitrowwidthm')
        .textContent,
    ).toBe('1');
  });

  it('keeps block area edits in local rows state seeded from the model', async () => {
    const user = userEvent.setup();
    renderTab(
      <AreaCalculatorTab
        model={{
          ...emptyModel,
          blockRows: [
            {
              id: 'row-1',
              blockMarkSequenceNo: 1,
              markLabel: '75/1AD',
              source: 'MANUAL',
              startingAreaHa: '',
              warnings: [],
            },
          ],
        }}
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' });
    await user.type(input, '3.5');

    expect((input as HTMLInputElement).value).toBe('3.5');
  });

  it('renders the road table and widths display-only', () => {
    renderTab(<AreaCalculatorTab model={emptyModel} />);

    // Road marks come from the first tab, so this pass has no add control and no
    // cell inputs. Widths are display values, so an empty one is the placeholder.
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(
      screen.queryByRole('textbox', { name: 'Road name for section of road assessed' }),
    ).toBeNull();

    const width = screen.getByTestId('card-item-content-road-width-averagebuiltroadsurfacewidthm');
    expect(width.textContent).toBe('--');
    expect(
      screen.queryByRole('textbox', { name: 'Average built road surface width (m)' }),
    ).toBeNull();
  });

  it('mapsTheCuttingAuthorityValueToTheBlockMarkLabel', () => {
    renderTab(
      <AreaCalculatorTab
        model={{
          ...emptyModel,
          blockRows: [
            {
              id: 'row-1',
              blockMarkSequenceNo: 7,
              markLabel: '75/1AD',
              source: 'MANUAL',
              startingAreaHa: '',
              warnings: [],
            },
          ],
          roadSections: [
            {
              id: 'road-1',
              roadName: 'Main road',
              accountedForInStartingArea: '',
              cuttingAuthorityMarkSequenceNo: '7',
              sectionStartM: '',
              sectionEndM: '',
              oneSidedOrTwoSided: '',
              roadSurfaceStatus: '',
            },
          ],
        }}
      />,
    );

    // The tab still derives the options from every block row; the table now
    // resolves a row's value against them instead of offering a select. The
    // label appears twice: as the card's primary mark and as the table cell.
    expect(screen.getAllByText('75/1AD')).toHaveLength(2);
  });

  it('showsTheRawCuttingAuthority_whenNoMarksAreAvailable', () => {
    renderTab(
      <AreaCalculatorTab
        model={{
          ...emptyModel,
          roadSections: [
            {
              id: 'road-1',
              roadName: '',
              accountedForInStartingArea: '',
              cuttingAuthorityMarkSequenceNo: '7',
              sectionStartM: '',
              sectionEndM: '',
              oneSidedOrTwoSided: '',
              roadSurfaceStatus: '',
            },
          ],
        }}
      />,
    );

    // With no options to resolve against, the stored value is shown rather than
    // blanked. The old "Options to be provided" note belonged to the select.
    expect(screen.getByText('7')).toBeTruthy();
    expect(screen.queryByText('Options to be provided')).toBeNull();
  });

  describe('advisory total', () => {
    // The tab renders the total as a sentence inside a plain element, so strip
    // the leading words rather than asserting on the whole string.
    const totalText = () =>
      (screen.getByTestId('area-calculator-total').textContent ?? '')
        .replace(/^Total net waste area:/, '')
        .replace(/ha$/, '')
        .trim();

    const rowModel = (netWasteAreaHa: string, serverTotal: number | null) => ({
      ...emptyModel,
      blockRows: [
        {
          id: 'row-1',
          blockMarkSequenceNo: 1,
          markLabel: '75/1AD',
          source: 'MANUAL' as const,
          startingAreaHa: '',
          netWasteAreaHa,
          warnings: [],
        },
      ],
      totalNetWasteAreaHa: serverTotal,
    });

    // Net waste area is read-only in the card (the value belongs to the mark),
    // so invalid values can only arrive from the payload. Editing the starting
    // area is what flips the tab onto the client-side sum, which is the path
    // that must reject them.
    it.each([
      ['1.2345', '-'],
      ['0.0001', '-'],
      ['0', '0'],
      ['1.5', '1.5'],
    ])('client total over a payload net waste area of %s renders %s', async (value, expected) => {
      const user = userEvent.setup();
      renderTab(<AreaCalculatorTab model={rowModel(value, null)} />);

      await user.type(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' }), '2');

      expect(totalText()).toBe(expected);
    });

    it('follows a refetched server total when the user has not edited any row', () => {
      const { rerenderTab } = renderTab(<AreaCalculatorTab model={rowModel('1.5', 1.5)} />);
      expect(totalText()).toBe('1.5');

      // The page keys the tab by block, so a refetch of the same block rebuilds
      // the model without remounting. The stale local rows must not win.
      rerenderTab(<AreaCalculatorTab model={rowModel('2', 2)} />);
      expect(totalText()).toBe('2');
    });

    it('keeps a user edit authoritative over a later refetch', async () => {
      const user = userEvent.setup();
      const { rerenderTab } = renderTab(<AreaCalculatorTab model={rowModel('1.5', 1.5)} />);

      await user.type(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' }), '2');
      expect(totalText()).toBe('1.5');

      rerenderTab(<AreaCalculatorTab model={rowModel('2', 2)} />);
      expect(totalText()).toBe('1.5');
    });

    it('uses the server total while the card has reported no edit', async () => {
      const user = userEvent.setup();
      renderTab(<AreaCalculatorTab model={rowModel('1.5', 99)} />);
      expect(totalText()).toBe('99');

      await user.type(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' }), '2');
      expect(totalText()).toBe('1.5');
    });

    describe('per-row refresh', () => {
      const twoRowModel = (first: string, second: string, serverTotal: number) => ({
        ...emptyModel,
        blockRows: [
          {
            id: 'row-1',
            blockMarkSequenceNo: 1,
            markLabel: '75/1AD',
            source: 'MANUAL' as const,
            startingAreaHa: '',
            netWasteAreaHa: first,
            warnings: [],
          },
          {
            id: 'row-2',
            blockMarkSequenceNo: 2,
            markLabel: 'RT0001',
            source: 'MANUAL' as const,
            startingAreaHa: '',
            netWasteAreaHa: second,
            warnings: [],
          },
        ],
        totalNetWasteAreaHa: serverTotal,
      });

      it('follows a refetched server total while no edit has been reported', () => {
        const { rerenderTab } = renderTab(
          <AreaCalculatorTab model={twoRowModel('1.5', '2', 3.5)} />,
        );
        expect(totalText()).toBe('3.5');

        rerenderTab(<AreaCalculatorTab model={twoRowModel('1.5', '5', 6.5)} />);
        expect(totalText()).toBe('6.5');
      });

      it('follows the model in read-only mode, where no edit is possible', () => {
        const { rerenderTab } = renderTab(
          <AreaCalculatorTab model={{ ...twoRowModel('1.5', '2', 3.5), mode: 'read-only' }} />,
        );
        expect(totalText()).toBe('3.5');

        rerenderTab(
          <AreaCalculatorTab model={{ ...twoRowModel('2', '5', 7), mode: 'read-only' }} />,
        );
        expect(totalText()).toBe('7');
      });
    });
  });

  describe('total', () => {
    it('shows the server total on load, rounded to three decimals, as inline sentence', () => {
      renderTab(<AreaCalculatorTab model={{ ...emptyModel, totalNetWasteAreaHa: 1.234567 }} />);

      expect(screen.getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 1.235 ha',
      );
    });

    it('renders a dash when there is no total and zero as a real total', () => {
      const { unmount } = renderTab(<AreaCalculatorTab model={emptyModel} />);

      expect(screen.getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: - ha',
      );
      unmount();

      renderTab(<AreaCalculatorTab model={{ ...emptyModel, totalNetWasteAreaHa: 0 }} />);

      expect(screen.getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 0 ha',
      );
    });

    it('recomputes from the row net waste values once a row diverges from the model', async () => {
      const user = userEvent.setup();
      renderTab(
        <AreaCalculatorTab
          model={{
            ...emptyModel,
            blockRows: [
              makeBlockRow({ id: 'row-1', markLabel: 'TM-1', netWasteAreaHa: '1.23' }),
              makeBlockRow({ id: 'row-2', markLabel: 'TM-2', netWasteAreaHa: '2' }),
            ],
            totalNetWasteAreaHa: 99,
          }}
        />,
      );

      expect(screen.getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 99 ha',
      );

      // The frame renders net waste area read-only (174:35593), so divergence
      // comes from an editable field; the total then sums every row's value,
      // including the secondary mark that the card no longer renders.
      await user.type(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' }), '5');

      expect(screen.getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: 3.23 ha',
      );
    });

    it('falls back to a dash when a row has no net waste area to sum', async () => {
      const user = userEvent.setup();
      renderTab(
        <AreaCalculatorTab
          model={{
            ...emptyModel,
            blockRows: [
              makeBlockRow({ id: 'row-1', markLabel: 'TM-1', netWasteAreaHa: '' }),
              makeBlockRow({ id: 'row-2', markLabel: 'TM-2', netWasteAreaHa: '2' }),
            ],
            totalNetWasteAreaHa: 99,
          }}
        />,
      );

      await user.type(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' }), '5');

      // An empty row value is never coerced to 0: the total becomes unavailable.
      expect(screen.getByTestId('area-calculator-total').textContent).toBe(
        'Total net waste area: - ha',
      );
    });
  });

  it('renders supplied rows read-only without any editing control or row action', () => {
    renderTab(
      <AreaCalculatorTab
        model={{
          ...emptyModel,
          mode: 'read-only',
          blockRows: [
            makeBlockRow({
              startingAreaHa: '10',
              startingAreaType: 'NET',
              netWasteAreaHa: '9.5',
            }),
          ],
          roadSections: [
            makeRoadSection({
              roadName: 'Main road',
              sectionStartM: '0',
              sectionEndM: '120',
              roadSurfaceStatus: 'Present',
            }),
          ],
          totalNetWasteAreaHa: 9.5,
        }}
      />,
    );

    expect(screen.getByText('Main road')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.getByTestId('area-calculator-total').textContent).toBe(
      'Total net waste area: 9.5 ha',
    );
  });
});
