import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import BlockAreaDetailsCard from './index';

import type { BlockAreaRow } from '../types';

const FTA_PREFILL_DESCRIPTION =
  'Starting area was prefilled from FTA. Editing it makes the value manual.';
const FTA_NO_DATA_MESSAGE =
  'FTA data is not available for this row. Enter the area manually or try again later.';

/**
 * Builds a complete block area row with every new field empty by default.
 *
 * @param overrides - Row fields to replace.
 * @returns A block area row.
 */
const makeRow = (overrides: Partial<BlockAreaRow> = {}): BlockAreaRow => ({
  id: 'row-1',
  blockMarkSequenceNo: 1,
  markLabel: '75/1AD',
  source: 'MANUAL',
  startingAreaHa: '',
  netWasteAreaHa: '',
  roadPermitMark: '',
  startingAreaType: '',
  totalReserveAndRetentionAreaHa: '',
  totalNpAreaHa: '',
  additionalAreasWithWastePresentHa: '',
  warnings: [],
  ...overrides,
});

/**
 * Stateful wrapper so edits round-trip through `onChange` like the tab does.
 *
 * @param props - Initial rows and mode.
 * @returns The card wired to local state.
 */
const Harness = ({
  initialRows,
  mode = 'form',
}: {
  initialRows: BlockAreaRow[];
  mode?: 'form' | 'read-only';
}) => {
  const [rows, setRows] = useState(initialRows);
  return <BlockAreaDetailsCard rows={rows} mode={mode} onChange={setRows} />;
};

describe('BlockAreaDetailsCard', () => {
  describe('captured labels and controls', () => {
    it('shouldRenderCapturedLabels_forEachRow', () => {
      render(<Harness initialRows={[makeRow()]} />);

      expect(screen.getByText('Starting area from FTA (ha)')).toBeTruthy();
      expect(screen.getByText('Primary mark')).toBeTruthy();
      expect(screen.getByText('Road permit mark')).toBeTruthy();
      expect(screen.getByText('Net waste area (ha)')).toBeTruthy();
      expect(screen.getByText('Total reserve and retention areas (ha)')).toBeTruthy();
      expect(screen.getByText('Total NP areas (excluding road NP areas) (ha)')).toBeTruthy();
      expect(screen.getByText('Additional areas with waste present (ha)')).toBeTruthy();
    });

    it('shouldRenderOnlyLabelledInputs_whenTheDesignThirdInputHasNoLabel', () => {
      render(<Harness initialRows={[makeRow()]} />);

      // Starting area plus the four labelled area fields; the design's third
      // area input is omitted until #1623 provides a label.
      expect(screen.getAllByRole('textbox')).toHaveLength(5);
      expect(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' })).toBeTruthy();
      expect(screen.getByRole('textbox', { name: 'Net waste area (ha)' })).toBeTruthy();
      expect(
        screen.getByRole('textbox', { name: 'Total reserve and retention areas (ha)' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('textbox', { name: 'Total NP areas (excluding road NP areas) (ha)' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('textbox', { name: 'Additional areas with waste present (ha)' }),
      ).toBeTruthy();
    });

    it('shouldRenderNetAndGrossOptions_forTheStartingAreaType', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const typeSelect = screen.getByRole('combobox', { name: 'Starting area type' });
      expect(Array.from((typeSelect as HTMLSelectElement).options).map(({ text }) => text)).toEqual(
        ['Select', 'Net', 'Gross'],
      );

      await user.selectOptions(typeSelect, 'GROSS');
      expect((typeSelect as HTMLSelectElement).value).toBe('GROSS');
    });
  });

  describe('provenance', () => {
    it('shouldShowPrefillTagAndDescription_whenRowIsPrefilled', () => {
      render(
        <Harness initialRows={[makeRow({ source: 'FTA_PREFILL', startingAreaHa: '12.5' })]} />,
      );

      const tag = screen.getByRole('button', { name: 'FTA prefill' });
      expect(tag.getAttribute('aria-describedby')).toBeTruthy();
      expect(screen.getByText(FTA_PREFILL_DESCRIPTION)).toBeTruthy();
    });

    it('shouldNotShowPrefillTag_whenRowIsManual', () => {
      render(<Harness initialRows={[makeRow({ source: 'MANUAL', startingAreaHa: '12.5' })]} />);

      expect(screen.queryByText('FTA prefill')).toBeNull();
      expect(screen.queryByText(FTA_PREFILL_DESCRIPTION)).toBeNull();
    });

    it('shouldNotShowPrefillTag_whenStartingAreaIsMissing', () => {
      render(<Harness initialRows={[makeRow({ source: 'FTA_PREFILL', startingAreaHa: '' })]} />);

      expect(screen.queryByText('FTA prefill')).toBeNull();
    });

    it('shouldMakeStartingAreaManual_whenItIsEdited', async () => {
      const user = userEvent.setup();
      render(
        <Harness initialRows={[makeRow({ source: 'FTA_PREFILL', startingAreaHa: '12.5' })]} />,
      );

      expect(screen.getByText('FTA prefill')).toBeTruthy();

      const input = screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' });
      await user.type(input, '1');

      expect((input as HTMLInputElement).value).toBe('12.51');
      expect(screen.queryByText('FTA prefill')).toBeNull();
    });
  });

  describe('FTA no-data warning', () => {
    it('shouldShowWarning_onAffectedRowOnly_andNeverTheToken', () => {
      render(
        <Harness
          initialRows={[
            makeRow({ id: 'row-1', markLabel: 'TM-A' }),
            makeRow({ id: 'row-2', markLabel: 'TM-B', warnings: ['FTA_NO_DATA', 'Check area'] }),
          ]}
        />,
      );

      expect(screen.getAllByText(FTA_NO_DATA_MESSAGE)).toHaveLength(1);
      const affectedRow = screen.getByRole('region', { name: 'Block area details for TM-B' });
      expect(within(affectedRow).getByText(FTA_NO_DATA_MESSAGE)).toBeTruthy();
      expect(within(affectedRow).getByText('Check area')).toBeTruthy();
      expect(screen.queryByText('FTA_NO_DATA')).toBeNull();
    });

    it('shouldKeepWarning_whenTheAreaIsEmpty', () => {
      render(<Harness initialRows={[makeRow({ warnings: ['FTA_NO_DATA'] })]} />);

      expect(screen.getByText(FTA_NO_DATA_MESSAGE)).toBeTruthy();
      expect(
        (screen.getByRole('textbox', { name: 'Net waste area (ha)' }) as HTMLInputElement).value,
      ).toBe('');
    });

    it('shouldRenderEachOtherWarningOnce_whenWarningsRepeat', () => {
      render(<Harness initialRows={[makeRow({ warnings: ['Check area', 'Check area'] })]} />);

      expect(screen.getAllByText('Check area')).toHaveLength(1);
    });
  });

  describe('numeric values', () => {
    it('shouldKeepValueAndMarkInvalid_whenTheValueIsNotANumber', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', { name: 'Net waste area (ha)' });
      await user.type(input, 'abc');

      expect((input as HTMLInputElement).value).toBe('abc');
      expect(screen.getByText('Enter a number.')).toBeTruthy();
    });

    it('shouldKeepValueAndMarkInvalid_whenMoreThanThreeDecimals', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', { name: 'Net waste area (ha)' });
      await user.type(input, '1.2345');

      expect((input as HTMLInputElement).value).toBe('1.2345');
      expect(screen.getByText('Use at most three decimals.')).toBeTruthy();
    });

    it('shouldAcceptThreeDecimals_withoutInvalidText', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      await user.type(screen.getByRole('textbox', { name: 'Net waste area (ha)' }), '0.125');

      expect(screen.queryByText('Use at most three decimals.')).toBeNull();
      expect(screen.queryByText('Enter at least 0.01.')).toBeNull();
    });

    it('shouldTreatZeroAsAValue_notAsEmpty', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', { name: 'Net waste area (ha)' });
      await user.type(input, '0');

      expect((input as HTMLInputElement).value).toBe('0');
      expect(screen.queryByText('Enter at least 0.01.')).toBeNull();
    });

    it('shouldKeepValueAndMarkInvalid_whenNonZeroValueIsBelowMinimum', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', { name: 'Net waste area (ha)' });
      await user.type(input, '0.001');

      expect((input as HTMLInputElement).value).toBe('0.001');
      expect(screen.getByText('Enter at least 0.01.')).toBeTruthy();
    });

    it('shouldNotMarkEmptyAreaInvalid', () => {
      render(<Harness initialRows={[makeRow()]} />);

      expect(screen.queryByText('Enter a number.')).toBeNull();
      expect(screen.queryByText('Use at most three decimals.')).toBeNull();
      expect(screen.queryByText('Enter at least 0.01.')).toBeNull();
    });
  });

  describe('read-only mode', () => {
    it('shouldRenderValues_andNoEditableControl', () => {
      render(
        <Harness
          mode="read-only"
          initialRows={[
            makeRow({
              startingAreaHa: '12.5',
              startingAreaType: 'NET',
              netWasteAreaHa: '9.5',
              totalReserveAndRetentionAreaHa: '1.25',
              source: 'FTA_PREFILL',
            }),
          ]}
        />,
      );

      expect(screen.getByText('12.5')).toBeTruthy();
      expect(screen.getByText('9.5')).toBeTruthy();
      expect(screen.getByText('1.25')).toBeTruthy();
      expect(screen.getByText('FTA prefill')).toBeTruthy();

      // The option menu renders as a read-only dropdown: still visible, but it
      // cannot be opened or changed and carries no change handler. Text values
      // render through ReadonlyInput, so there is no editable control at all.
      const typeSelect = screen.getByRole('combobox', { name: 'Starting area type' });
      expect(typeSelect.getAttribute('aria-readonly')).toBe('true');
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(screen.queryByRole('spinbutton')).toBeNull();
      expect(screen.queryByRole('checkbox')).toBeNull();
      expect(screen.queryByRole('radio')).toBeNull();
      expect(screen.queryByRole('slider')).toBeNull();
      // The provenance tag's tooltip trigger is the only focusable element and
      // it is not editable.
      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'FTA prefill' })).toBeTruthy();
    });

    it('shouldRenderThePlaceholder_forEveryEmptyValue_neverACoercedZero', () => {
      render(<Harness mode="read-only" initialRows={[makeRow()]} />);

      // Starting area, road permit mark and the four area fields are empty.
      expect(screen.getAllByText('--')).toHaveLength(6);
      expect(screen.queryByText('0')).toBeNull();
    });
  });

  describe('onChange contract', () => {
    it('shouldReceiveTheCompleteNextRows_whenAValueIsEdited', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<BlockAreaDetailsCard rows={[makeRow()]} mode="form" onChange={onChange} />);

      await user.type(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' }), '7');

      expect(onChange).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: 'row-1', startingAreaHa: '7', source: 'MANUAL' }),
      ]);
    });

    it('shouldRenderNothing_whenThereAreNoRows', () => {
      render(<Harness initialRows={[]} />);

      expect(screen.queryByText('Starting area from FTA (ha)')).toBeNull();
      expect(screen.queryByRole('textbox')).toBeNull();
    });
  });
});
