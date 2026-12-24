import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import RoadSectionsTable from './index';

import type { RoadSectionRow } from '../types';
import type { RoadSelectOption } from './index';

/** Cutting authority options used by the harness, as the tab derives them. */
const CUTTING_AUTHORITY_OPTIONS: readonly RoadSelectOption[] = [{ value: '1', label: '75/1AD' }];

/**
 * Builds a complete road section row with every field empty by default.
 *
 * @param overrides - Row fields to replace.
 * @returns A road section row.
 */
const makeRow = (overrides: Partial<RoadSectionRow> = {}): RoadSectionRow => ({
  id: 'row-1',
  roadName: '',
  accountedForInStartingArea: '',
  cuttingAuthorityMarkSequenceNo: '',
  sectionStartM: '',
  sectionEndM: '',
  oneSidedOrTwoSided: '',
  roadSurfaceStatus: '',
  ...overrides,
});

/**
 * Builds many rows with distinct ids.
 *
 * @param count - Number of rows.
 * @returns The rows.
 */
const makeRows = (count: number): RoadSectionRow[] =>
  Array.from({ length: count }, (_, index) =>
    makeRow({ id: `row-${index + 1}`, roadName: `Road ${index + 1}` }),
  );

/**
 * Stateful wrapper so edits round-trip through `onChange` like the tab does.
 *
 * @param props - Initial rows, mode and cutting authority options.
 * @returns The table wired to local state.
 */
const Harness = ({
  initialRows,
  mode = 'form',
  cuttingAuthorityOptions = CUTTING_AUTHORITY_OPTIONS,
}: {
  initialRows: RoadSectionRow[];
  mode?: 'form' | 'read-only';
  cuttingAuthorityOptions?: readonly RoadSelectOption[];
}) => {
  const [rows, setRows] = useState(initialRows);

  return (
    <RoadSectionsTable
      rows={rows}
      mode={mode}
      cuttingAuthorityOptions={cuttingAuthorityOptions}
      onChange={setRows}
    />
  );
};

/**
 * Reads the option texts of a select by its accessible name.
 *
 * @param name - Accessible select name.
 * @returns The option texts.
 */
const getOptionTexts = (name: string): string[] =>
  Array.from((screen.getByRole('combobox', { name }) as HTMLSelectElement).options).map(
    ({ text }) => text,
  );

/**
 * Reads the values of every textbox sharing an accessible name.
 *
 * @param name - Accessible textbox name.
 * @returns The input values.
 */
const getTextValues = (name: string): string[] =>
  screen.getAllByRole('textbox', { name }).map((input) => (input as HTMLInputElement).value);

describe('RoadSectionsTable', () => {
  describe('columns and option domains', () => {
    it('shouldRenderTheNineCapturedColumns', () => {
      render(<Harness initialRows={[makeRow()]} />);

      expect(screen.getAllByRole('columnheader').map(({ textContent }) => textContent)).toEqual([
        'Road name for section of road assessed',
        'Is it accounted for in starting area?',
        'Cutting authority is it located in',
        'Section starts from road station (m)',
        'Section ends at road station (m)',
        'Total section length (m)',
        'One-sided or two-sided?',
        'Road surface status',
        'Actions',
      ]);
    });

    it('shouldRenderTheCapturedOptionDomains', () => {
      render(<Harness initialRows={[makeRow()]} />);

      expect(getOptionTexts('Is it accounted for in starting area?')).toEqual([
        'Choose an option',
        'Yes',
        'No',
      ]);
      expect(getOptionTexts('One-sided or two-sided?')).toEqual([
        'Choose an option',
        'One-sided',
        'Two-sided',
      ]);
      expect(getOptionTexts('Road surface status')).toEqual([
        'Choose an option',
        'Present',
        'Debuilt',
        'Not built',
      ]);
    });

    it('shouldOfferTheCuttingAuthorityMarkLabels', () => {
      render(<Harness initialRows={[makeRow()]} />);

      expect(getOptionTexts('Cutting authority is it located in')).toEqual([
        'Choose an option',
        '75/1AD',
      ]);
    });

    it('shouldDisableCuttingAuthority_andShowTheExactNote_whenNoMarksAreAvailable', () => {
      render(<Harness initialRows={[makeRow()]} cuttingAuthorityOptions={[]} />);

      const select = screen.getByRole('combobox', { name: 'Cutting authority is it located in' });
      expect((select as HTMLSelectElement).disabled).toBe(true);
      expect(screen.getByText('Options to be provided')).toBeTruthy();
    });
  });

  describe('row actions', () => {
    it('shouldAddABlankRow_moveToItsPage_andFocusItsFirstInput', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={makeRows(10)} />);

      expect(getTextValues('Road name for section of road assessed')).toHaveLength(10);

      await user.click(screen.getByRole('button', { name: 'Add road section' }));

      expect(screen.getByText('11–11 of 11 items')).toBeTruthy();
      const nameInputs = screen.getAllByRole('textbox', {
        name: 'Road name for section of road assessed',
      });
      expect(nameInputs).toHaveLength(1);
      expect((nameInputs[0] as HTMLInputElement).value).toBe('');
      // eslint-disable-next-line testing-library/no-node-access -- focus assertion requires document.activeElement
      expect(document.activeElement).toBe(nameInputs[0]);
    });

    it('shouldFocusTheRowFirstInput_whenEditIsClicked', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow({ id: 'row-1' }), makeRow({ id: 'row-2' })]} />);

      await user.click(screen.getAllByRole('button', { name: 'Edit' })[1]);

      const nameInputs = screen.getAllByRole('textbox', {
        name: 'Road name for section of road assessed',
      });
      // eslint-disable-next-line testing-library/no-node-access -- focus assertion requires document.activeElement
      expect(document.activeElement).toBe(nameInputs[1]);
    });

    it('shouldReplicateOnlyTheLengthFields_intoARowInsertedAfterTheSource', async () => {
      const user = userEvent.setup();
      render(
        <Harness
          initialRows={[
            makeRow({
              id: 'row-1',
              roadName: 'Main',
              accountedForInStartingArea: 'Yes',
              cuttingAuthorityMarkSequenceNo: '1',
              sectionStartM: '5',
              sectionEndM: '12.5',
              oneSidedOrTwoSided: 'Two-sided',
              roadSurfaceStatus: 'Present',
            }),
            makeRow({ id: 'row-2', roadName: 'Spur' }),
          ]}
        />,
      );

      await user.click(screen.getAllByRole('button', { name: 'Replicate' })[0]);

      // The copy is inserted directly after the source (D-023 scope only).
      expect(getTextValues('Road name for section of road assessed')).toEqual(['Main', '', 'Spur']);
      expect(getTextValues('Section starts from road station (m)')).toEqual(['5', '5', '']);
      expect(getTextValues('Section ends at road station (m)')).toEqual(['12.5', '12.5', '']);
      expect(
        Array.from(
          (
            screen.getAllByRole('combobox', {
              name: 'Is it accounted for in starting area?',
            }) as HTMLSelectElement[]
          ).map((select) => select.value),
        ),
      ).toEqual(['Yes', '', '']);
      expect(
        Array.from(
          (
            screen.getAllByRole('combobox', {
              name: 'Cutting authority is it located in',
            }) as HTMLSelectElement[]
          ).map((select) => select.value),
        ),
      ).toEqual(['1', '', '']);
      expect(
        Array.from(
          (
            screen.getAllByRole('combobox', {
              name: 'One-sided or two-sided?',
            }) as HTMLSelectElement[]
          ).map((select) => select.value),
        ),
      ).toEqual(['Two-sided', '', '']);
      expect(
        Array.from(
          (
            screen.getAllByRole('combobox', { name: 'Road surface status' }) as HTMLSelectElement[]
          ).map((select) => select.value),
        ),
      ).toEqual(['Present', '', '']);
    });

    it('shouldSupportAKeyboardOnlyPath_toAddTabThroughAndDeleteARow', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[]} />);

      // Activate the add control with the keyboard, never a click.
      screen.getByRole('button', { name: 'Add road section' }).focus();
      await user.keyboard('{Enter}');

      const nameInput = screen.getByRole('textbox', {
        name: 'Road name for section of road assessed',
      });
      // eslint-disable-next-line testing-library/no-node-access -- focus assertion requires document.activeElement
      expect(document.activeElement).toBe(nameInput);

      // Tab walks every enabled control in the row in DOM order, so a control
      // that stops being reachable by keyboard fails here instead of being
      // skipped over by a direct focus() call.
      const expectFocused = (element: HTMLElement) => {
        // eslint-disable-next-line testing-library/no-node-access -- focus assertion requires document.activeElement
        expect(document.activeElement).toBe(element);
      };

      await user.tab();
      expectFocused(
        screen.getByRole('combobox', { name: 'Is it accounted for in starting area?' }),
      );

      await user.tab();
      expectFocused(screen.getByRole('combobox', { name: 'Cutting authority is it located in' }));

      await user.tab();
      expectFocused(screen.getByRole('textbox', { name: 'Section starts from road station (m)' }));

      await user.tab();
      expectFocused(screen.getByRole('textbox', { name: 'Section ends at road station (m)' }));

      await user.tab();
      expectFocused(screen.getByRole('combobox', { name: 'One-sided or two-sided?' }));

      await user.tab();
      expectFocused(screen.getByRole('combobox', { name: 'Road surface status' }));

      await user.tab();
      expectFocused(screen.getByRole('button', { name: 'Edit' }));

      await user.tab();
      expectFocused(screen.getByRole('button', { name: 'Replicate' }));

      await user.tab();
      expectFocused(screen.getByRole('button', { name: 'Delete' }));

      // Delete the row with the keyboard from the action button reached by Tab.
      await user.keyboard('{Enter}');

      expect(screen.getByText('No road sections yet.')).toBeTruthy();
    });

    it('shouldDeleteTheRow', async () => {
      const user = userEvent.setup();
      render(
        <Harness
          initialRows={[makeRow({ id: 'row-1', roadName: 'Main' }), makeRow({ id: 'row-2' })]}
        />,
      );

      await user.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

      expect(getTextValues('Road name for section of road assessed')).toEqual(['']);
      expect(screen.queryByDisplayValue('Main')).toBeNull();
    });
  });

  describe('derived total section length', () => {
    it('shouldDeriveEndMinusStart_roundedToThreeDecimals', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      await user.type(
        screen.getByRole('textbox', { name: 'Section starts from road station (m)' }),
        '1',
      );
      await user.type(
        screen.getByRole('textbox', { name: 'Section ends at road station (m)' }),
        '2.3456',
      );

      // 2.3456 - 1 = 1.3456, rounded to three decimals.
      expect(screen.getByText('1.346')).toBeTruthy();
    });

    it('shouldRenderDashAndEndError_andKeepBothStations_whenEndIsNotAfterStart', () => {
      render(<Harness initialRows={[makeRow({ sectionStartM: '30', sectionEndM: '20' })]} />);

      expect(screen.getByText('-')).toBeTruthy();
      expect(screen.getByText('End station must be greater than start station.')).toBeTruthy();
      expect(getTextValues('Section starts from road station (m)')).toEqual(['30']);
      expect(getTextValues('Section ends at road station (m)')).toEqual(['20']);
    });

    it('shouldUpdateTheLength_whenAStationChanges', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow({ sectionStartM: '10', sectionEndM: '25' })]} />);

      expect(screen.getByText('15')).toBeTruthy();

      const end = screen.getByRole('textbox', { name: 'Section ends at road station (m)' });
      await user.clear(end);
      await user.type(end, '35');

      expect(screen.getByText('25')).toBeTruthy();
    });
  });

  describe('required fields', () => {
    it('shouldNotShowRequiredErrors_forAFreshBlankRow', () => {
      render(<Harness initialRows={[makeRow()]} />);

      expect(screen.queryByText('This field is required.')).toBeNull();
    });

    it('shouldShowTheRequiredError_onlyAfterBlur', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', {
        name: 'Road name for section of road assessed',
      });
      await user.click(input);

      expect(screen.queryByText('This field is required.')).toBeNull();

      await user.tab();

      expect(screen.getByText('This field is required.')).toBeTruthy();
    });

    it('shouldShowTheRequiredError_forASelect_onlyAfterBlur', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      await user.click(screen.getByRole('combobox', { name: 'Road surface status' }));
      expect(screen.queryByText('This field is required.')).toBeNull();

      await user.tab();

      expect(screen.getByText('This field is required.')).toBeTruthy();
    });

    it('shouldKeepTheValueAndShowTheNumberError_whenAStationIsNotANumber', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const start = screen.getByRole('textbox', { name: 'Section starts from road station (m)' });
      await user.type(start, 'abc');
      await user.tab();

      expect((start as HTMLInputElement).value).toBe('abc');
      expect(screen.getByText('Enter a number.')).toBeTruthy();
    });
  });

  describe('pagination', () => {
    it('shouldDefaultToTenRowsPerPage_withTenTwentyThirtyOptions', () => {
      render(<Harness initialRows={makeRows(11)} />);

      expect(getTextValues('Road name for section of road assessed')).toHaveLength(10);
      const pageSizeSelect = screen.getByLabelText('Items per page:') as HTMLSelectElement;
      expect(Array.from(pageSizeSelect.options).map(({ value }) => value)).toEqual([
        '10',
        '20',
        '30',
      ]);
    });

    it('shouldPutTheEleventhRowOnPageTwo', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={makeRows(11)} />);

      await user.click(screen.getByRole('button', { name: 'Next page' }));

      expect(screen.getByText('11–11 of 11 items')).toBeTruthy();
      expect(getTextValues('Road name for section of road assessed')).toEqual(['Road 11']);
    });

    it('shouldStepBackOnePage_whenTheLastRowOfThePageIsDeleted', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={makeRows(11)} />);

      await user.click(screen.getByRole('button', { name: 'Next page' }));
      expect(screen.getByText('11–11 of 11 items')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: 'Delete' }));

      expect(screen.getByText('1–10 of 10 items')).toBeTruthy();
      expect(getTextValues('Road name for section of road assessed')).toHaveLength(10);
    });

    it('shouldRenderAnEmptyTableAsZeroOfZeroItems', () => {
      render(<Harness initialRows={[]} />);

      expect(screen.getByText('0 of 0 items')).toBeTruthy();
      expect(screen.getByText('No road sections yet.')).toBeTruthy();
      expect(screen.queryByRole('textbox')).toBeNull();
    });
  });

  describe('read-only mode', () => {
    it('shouldRenderValues_withoutEditableControlsOrRowActions', () => {
      render(
        <Harness
          mode="read-only"
          initialRows={[
            makeRow({
              roadName: 'Main',
              accountedForInStartingArea: 'Yes',
              cuttingAuthorityMarkSequenceNo: '1',
              sectionStartM: '5',
              sectionEndM: '12.5',
              oneSidedOrTwoSided: 'Two-sided',
              roadSurfaceStatus: 'Present',
            }),
          ]}
        />,
      );

      expect(screen.getByText('Main')).toBeTruthy();
      expect(screen.getByText('75/1AD')).toBeTruthy();
      expect(screen.getByText('7.5')).toBeTruthy();
      expect(screen.getByText('Present')).toBeTruthy();

      const table = screen.getByRole('table');
      expect(within(table).queryByRole('textbox')).toBeNull();
      expect(within(table).queryByRole('combobox')).toBeNull();
      expect(within(table).queryByRole('button')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Add road section' })).toBeNull();
    });

    it('shouldRenderAnEmptyReadOnlyTable_withoutTheAddControl', () => {
      render(<Harness mode="read-only" initialRows={[]} />);

      expect(screen.getByText('No road sections yet.')).toBeTruthy();
      expect(screen.getByText('0 of 0 items')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Add road section' })).toBeNull();
    });

    it('shouldFallBackToTheStoredValue_whenTheCuttingAuthorityOptionIsUnknown', () => {
      render(
        <Harness
          mode="read-only"
          initialRows={[makeRow({ cuttingAuthorityMarkSequenceNo: '99' })]}
        />,
      );

      expect(screen.getByText('99')).toBeTruthy();
    });
  });
});
