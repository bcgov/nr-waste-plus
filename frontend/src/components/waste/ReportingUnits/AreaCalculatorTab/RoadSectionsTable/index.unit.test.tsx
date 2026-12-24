import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PreferenceProvider } from '@/context/preference/PreferenceProvider';

import RoadSectionsTable from './index';

import type { RoadSectionRow } from '../types';
import type { RoadSelectOption } from './index';

const OPTIONS: readonly RoadSelectOption[] = [
  { value: '101', label: '75/1AD' },
  { value: '102', label: '75/2AD' },
];

/**
 * Builds a complete road section row.
 *
 * @param overrides - Fields to replace.
 * @returns A road section row.
 */
const makeRow = (overrides: Partial<RoadSectionRow> = {}): RoadSectionRow => ({
  id: 'section-1',
  roadName: 'Main road',
  accountedForInStartingArea: 'Yes',
  cuttingAuthorityMarkSequenceNo: '101',
  sectionStartM: '0',
  sectionEndM: '120',
  oneSidedOrTwoSided: 'One-sided',
  roadSurfaceStatus: 'Present',
  ...overrides,
});

/**
 * Renders the table inside the providers `TableResource` needs.
 *
 * `PreferenceProvider` runs a query for the saved column set, so it requires a
 * `QueryClientProvider` even though this table shows no toolbar.
 *
 * @param rows - Road section rows to display.
 * @param cuttingAuthorityOptions - Mark options for the authority column.
 * @returns Resolves once the table headers have rendered.
 */
const renderTable = async (
  rows: RoadSectionRow[],
  cuttingAuthorityOptions: readonly RoadSelectOption[] = OPTIONS,
): Promise<void> => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  render(
    <QueryClientProvider client={queryClient}>
      <PreferenceProvider>
        <RoadSectionsTable rows={rows} cuttingAuthorityOptions={cuttingAuthorityOptions} />
      </PreferenceProvider>
    </QueryClientProvider>,
  );

  await waitFor(() => {
    // With no rows TableResource short-circuits to its empty section and renders
    // no table at all, so either outcome means the component has settled.
    expect(
      screen.queryAllByRole('columnheader').length > 0 || screen.queryByText('No results') !== null,
    ).toBe(true);
  });
};

describe('RoadSectionsTable', () => {
  describe('captured copy and columns', () => {
    it('shouldRenderTheCapturedTitle_andHelperCopy', async () => {
      await renderTable([makeRow()]);

      expect(screen.getByRole('heading', { name: 'Road lengths and areas' })).toBeTruthy();
      expect(screen.getByText(/click ‘add’$/)).toBeTruthy();
    });

    it('shouldRenderTheEightDataColumns', async () => {
      await renderTable([makeRow()]);

      const headers = screen
        .getAllByRole('columnheader')
        .map((header) => header.textContent?.trim());

      expect(headers).toEqual([
        'Road name for section of road assessed',
        'Is it accounted for in starting area?',
        'Cutting authority is it located in',
        'Section starts from road station (m)',
        'Section ends at road station (m)',
        'Total section length (m)',
        'One-sided or two-sided?',
        'Road surface status',
      ]);
    });
  });

  describe('display values', () => {
    it('shouldRenderRowValues_asText_notControls', async () => {
      await renderTable([makeRow()]);

      expect(screen.getByText('Main road')).toBeTruthy();
      expect(screen.getByText('One-sided')).toBeTruthy();
      expect(screen.getByText('Present')).toBeTruthy();

      // Display-only pass: the table body carries no inputs, selects or row
      // actions. The pagination bar below it legitimately owns a page-size
      // combobox, so the check is scoped to the table itself.
      const table = screen.getByRole('table');

      expect(within(table).queryAllByRole('textbox')).toHaveLength(0);
      expect(within(table).queryAllByRole('combobox')).toHaveLength(0);
      expect(within(table).queryAllByRole('button')).toHaveLength(0);
      expect(screen.queryByRole('button', { name: 'Add' })).toBeNull();
    });

    it('shouldMapTheCuttingAuthorityValueToItsMarkLabel', async () => {
      await renderTable([makeRow({ cuttingAuthorityMarkSequenceNo: '102' })]);

      expect(screen.getByText('75/2AD')).toBeTruthy();
    });

    it('shouldShowTheRawValue_whenTheCuttingAuthorityIsNotAnOption', async () => {
      await renderTable([makeRow({ cuttingAuthorityMarkSequenceNo: '999' })]);

      expect(screen.getByText('999')).toBeTruthy();
    });

    it('shouldRenderDashes_forEveryUnenteredValue', async () => {
      await renderTable([
        makeRow({
          roadName: '',
          accountedForInStartingArea: '',
          cuttingAuthorityMarkSequenceNo: '',
          sectionStartM: '',
          sectionEndM: '',
          oneSidedOrTwoSided: '',
          roadSurfaceStatus: '',
        }),
      ]);

      // Eight columns: seven unentered values plus the underivable length.
      expect(screen.getAllByText('-')).toHaveLength(8);
    });
  });

  describe('derived total section length', () => {
    it('shouldDeriveLengthFromTheStations', async () => {
      await renderTable([makeRow({ sectionStartM: '12.5', sectionEndM: '145' })]);

      expect(screen.getByText('132.5')).toBeTruthy();
    });

    it('shouldRoundTheDerivedLength_toThreeDecimals', async () => {
      await renderTable([makeRow({ sectionStartM: '0', sectionEndM: '1.23456' })]);

      expect(screen.getByText('1.235')).toBeTruthy();
    });

    it('shouldDeriveNothing_whenTheEndStationIsNotAfterTheStart', async () => {
      await renderTable([makeRow({ sectionStartM: '120', sectionEndM: '0' })]);

      // The stored stations are never clamped or rewritten.
      expect(screen.getAllByText('120')).toHaveLength(1);
      expect(screen.getAllByText('0')).toHaveLength(1);
      expect(screen.getAllByText('-')).toHaveLength(1);
    });

    it('shouldDeriveNothing_whenAStationIsNotANumber', async () => {
      await renderTable([makeRow({ sectionEndM: 'abc' })]);

      expect(screen.getByText('abc')).toBeTruthy();
      expect(screen.getAllByText('-')).toHaveLength(1);
    });
  });

  describe('local paging', () => {
    it('shouldSliceRowsLocally_andShowTheRange', async () => {
      const rows = Array.from({ length: 12 }, (_, index) =>
        makeRow({ id: `section-${index}`, roadName: `Road ${index}` }),
      );
      await renderTable(rows);

      expect(screen.getByText('Road 0')).toBeTruthy();
      expect(screen.getByText('Road 9')).toBeTruthy();
      expect(screen.queryByText('Road 10')).toBeNull();
      expect(screen.getByText('1-10 of 12 items')).toBeTruthy();
    });

    it('shouldRenderTheEmptySection_whenThereAreNoRows', async () => {
      await renderTable([]);

      expect(screen.getByText('No results')).toBeTruthy();
    });
  });
});
