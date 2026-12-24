import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import AreaCalculatorTab, { buildAreaCalculatorModel } from './index';

import type { AreaCalculatorModel, BlockAreaRow, RoadSectionRow } from './types';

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
    render(<AreaCalculatorTab model={emptyModel} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Area calculator' })).toBeTruthy();
    expect(screen.getByText('No block area rows yet.')).toBeTruthy();
    expect(screen.getByText('Road area details')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Road lengths and areas' })).toBeTruthy();
    expect(screen.getByText('No road sections yet.')).toBeTruthy();
    expect(screen.getByText('0 of 0 items')).toBeTruthy();
    // Form mode renders the three road widths as editable inputs.
    expect(
      screen.getByRole('textbox', { name: 'Average built road surface width (m)' }),
    ).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Total external road RoW width (m)' })).toBeTruthy();
    expect(
      screen.getByRole('textbox', {
        name: 'Total internal road permit or other timbermark RoW width (m)',
      }),
    ).toBeTruthy();
  });

  it('shows the editable tag in form mode', () => {
    render(<AreaCalculatorTab model={emptyModel} />);

    expect(screen.getByText('Editable')).toBeTruthy();
    expect(screen.queryByText('Read only')).toBeNull();
  });

  it('shows the read-only tag in read-only mode without road editing controls', () => {
    render(<AreaCalculatorTab model={{ ...emptyModel, mode: 'read-only' }} />);

    expect(screen.getByText('Read only')).toBeTruthy();
    expect(screen.queryByText('Editable')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add road section' })).toBeNull();
  });

  it('renders supplied rows through the block area details card, road table and widths', () => {
    render(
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
    expect(screen.getByText('Starting area from FTA (ha)')).toBeTruthy();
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
    render(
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

  it('keeps road section and width edits in local state seeded from the model', async () => {
    const user = userEvent.setup();
    render(<AreaCalculatorTab model={emptyModel} />);

    await user.click(screen.getByRole('button', { name: 'Add road section' }));
    const roadName = screen.getByRole('textbox', {
      name: 'Road name for section of road assessed',
    });
    await user.type(roadName, 'Main');
    expect((roadName as HTMLInputElement).value).toBe('Main');

    const width = screen.getByRole('textbox', { name: 'Average built road surface width (m)' });
    await user.type(width, '4.5');
    expect((width as HTMLInputElement).value).toBe('4.5');
  });

  it('offers the block marks as cutting authority options', () => {
    render(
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
              roadName: '',
              accountedForInStartingArea: '',
              cuttingAuthorityMarkSequenceNo: '',
              sectionStartM: '',
              sectionEndM: '',
              oneSidedOrTwoSided: '',
              roadSurfaceStatus: '',
            },
          ],
        }}
      />,
    );

    const select = screen.getByRole('combobox', { name: 'Cutting authority is it located in' });
    expect(Array.from((select as HTMLSelectElement).options).map(({ text }) => text)).toEqual([
      'Choose an option',
      '75/1AD',
    ]);
  });

  it('disables the cutting authority control with the exact note when no marks are available', () => {
    render(
      <AreaCalculatorTab
        model={{
          ...emptyModel,
          roadSections: [
            {
              id: 'road-1',
              roadName: '',
              accountedForInStartingArea: '',
              cuttingAuthorityMarkSequenceNo: '',
              sectionStartM: '',
              sectionEndM: '',
              oneSidedOrTwoSided: '',
              roadSurfaceStatus: '',
            },
          ],
        }}
      />,
    );

    const select = screen.getByRole('combobox', { name: 'Cutting authority is it located in' });
    expect((select as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByText('Options to be provided')).toBeTruthy();
  });

  describe('advisory total', () => {
    const totalText = () =>
      screen.getByTestId('card-item-content-area-calculator-total').textContent;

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

    it.each([
      ['1.2345', '-'],
      ['0.0001', '-'],
      ['0', '0'],
      ['1.5', '1.5'],
    ])('client total for the entered value %s renders %s', async (value, expected) => {
      const user = userEvent.setup();
      render(<AreaCalculatorTab model={rowModel('', null)} />);

      const input = screen.getByRole('textbox', { name: 'Net waste area (ha)' });
      await user.type(input, value);

      expect(totalText()).toBe(expected);
    });

    it('follows a refetched server total when the user has not edited any row', () => {
      const { rerender } = render(<AreaCalculatorTab model={rowModel('1.5', 1.5)} />);
      expect(totalText()).toBe('1.5');

      // The page keys the tab by block, so a refetch of the same block rebuilds
      // the model without remounting. The stale local rows must not win.
      rerender(<AreaCalculatorTab model={rowModel('2', 2)} />);
      expect(totalText()).toBe('2');
    });

    it('keeps a user edit authoritative over a later refetch', async () => {
      const user = userEvent.setup();
      const { rerender } = render(<AreaCalculatorTab model={rowModel('1.5', 1.5)} />);

      await user.type(screen.getByRole('textbox', { name: 'Net waste area (ha)' }), '3');
      expect(totalText()).toBe('1.53');

      rerender(<AreaCalculatorTab model={rowModel('2', 2)} />);
      expect(totalText()).toBe('1.53');
    });

    it('restores the server total when an edit is reverted to the server value', async () => {
      const user = userEvent.setup();
      render(<AreaCalculatorTab model={rowModel('1.5', 99)} />);

      const input = screen.getByRole('textbox', { name: 'Net waste area (ha)' });
      await user.clear(input);
      await user.type(input, '4');
      expect(totalText()).toBe('4');

      await user.clear(input);
      await user.type(input, '1.5');
      expect(totalText()).toBe('99');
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

      it('refreshes an untouched row after another row was edited', async () => {
        const user = userEvent.setup();
        const { rerender } = render(<AreaCalculatorTab model={twoRowModel('1.5', '2', 3.5)} />);

        const [first] = screen.getAllByRole('textbox', { name: 'Net waste area (ha)' });
        await user.clear(first);
        await user.type(first, '4');
        expect(totalText()).toBe('6');

        // row-1 holds the user's edit; row-2 was never touched, so it must
        // follow the refreshed server value rather than its mount-time copy.
        rerender(<AreaCalculatorTab model={twoRowModel('1.5', '5', 6.5)} />);
        expect(totalText()).toBe('9');
      });

      it('follows the model in read-only mode, where no edit is possible', () => {
        const { rerender } = render(
          <AreaCalculatorTab model={{ ...twoRowModel('1.5', '2', 3.5), mode: 'read-only' }} />,
        );
        expect(totalText()).toBe('3.5');

        rerender(<AreaCalculatorTab model={{ ...twoRowModel('2', '5', 7), mode: 'read-only' }} />);
        expect(totalText()).toBe('7');
      });
    });
  });

  describe('total', () => {
    it('shows the server total on load, rounded to three decimals, always qualified as advisory', () => {
      render(<AreaCalculatorTab model={{ ...emptyModel, totalNetWasteAreaHa: 1.234567 }} />);

      expect(screen.getByTestId('card-item-content-area-calculator-total').textContent).toBe(
        '1.235',
      );
      expect(screen.getByText('Advisory')).toBeTruthy();
      expect(screen.getByText('Value is calculated and may change after save.')).toBeTruthy();
    });

    it('renders a dash when there is no total and zero as a real total', () => {
      const { unmount } = render(<AreaCalculatorTab model={emptyModel} />);

      expect(screen.getByTestId('card-item-content-area-calculator-total').textContent).toBe('-');
      unmount();

      render(<AreaCalculatorTab model={{ ...emptyModel, totalNetWasteAreaHa: 0 }} />);

      expect(screen.getByTestId('card-item-content-area-calculator-total').textContent).toBe('0');
    });

    it('recomputes from the row net waste values after an edit and falls back to a dash for an invalid row', async () => {
      const user = userEvent.setup();
      render(
        <AreaCalculatorTab
          model={{
            ...emptyModel,
            blockRows: [
              makeBlockRow({ id: 'row-1', netWasteAreaHa: '1.23' }),
              makeBlockRow({ id: 'row-2', netWasteAreaHa: '2' }),
            ],
            totalNetWasteAreaHa: 99,
          }}
        />,
      );

      expect(screen.getByTestId('card-item-content-area-calculator-total').textContent).toBe('99');

      const netWasteInputs = screen.getAllByRole('textbox', { name: 'Net waste area (ha)' });
      await user.clear(netWasteInputs[1]);
      await user.type(netWasteInputs[1], '0.5');

      expect(screen.getByTestId('card-item-content-area-calculator-total').textContent).toBe(
        '1.73',
      );

      // An empty row value is never coerced to 0: the total becomes unavailable.
      await user.clear(netWasteInputs[1]);

      expect(screen.getByTestId('card-item-content-area-calculator-total').textContent).toBe('-');
    });
  });

  it('renders supplied rows read-only without any editing control or row action', () => {
    render(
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

    expect(screen.getByText('Read only')).toBeTruthy();
    expect(screen.getByText('Main road')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add road section' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.getByTestId('card-item-content-area-calculator-total').textContent).toBe('9.5');
  });
});
