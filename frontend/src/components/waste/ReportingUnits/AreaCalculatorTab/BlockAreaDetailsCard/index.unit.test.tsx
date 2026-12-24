import { render, screen } from '@testing-library/react';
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
  return <BlockAreaDetailsCard initialRows={rows} mode={mode} onChange={setRows} />;
};

describe('BlockAreaDetailsCard', () => {
  describe('captured labels and controls', () => {
    it('shouldRenderCapturedLabels_forTheThreeDesignRows', () => {
      render(<Harness initialRows={[makeRow({ roadPermitMark: 'RT0001' })]} />);

      // Row 1.
      expect(screen.getAllByText('Starting area from FTA (ha)').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Primary mark')).toBeTruthy();
      // Row 2 (Figma 174:35620) - both read-only.
      expect(screen.getByText('Road permit timber mark')).toBeTruthy();
      expect(screen.getByText('Net waste area (ha)')).toBeTruthy();
      // Row 3 (Figma 161:26463) - the card's only free inputs.
      expect(screen.getByText('Total reserve and retention areas (ha)')).toBeTruthy();
      expect(screen.getByText('Total NP areas (excluding road NP areas) (ha)')).toBeTruthy();
      expect(screen.getByText('Additional areas with waste present (ha)')).toBeTruthy();
    });

    it('shouldRenderEditableInputs_forTheStartingAreaAndBlockAreas_only', () => {
      render(<Harness initialRows={[makeRow()]} />);

      // Starting area value + the three block-level area fields. Net/Gross is a
      // select (combobox); the road permit mark and net waste area are read-only
      // values, so neither is a textbox.
      expect(screen.getAllByRole('textbox')).toHaveLength(4);
      expect(screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' })).toBeTruthy();
      expect(
        screen.getByRole('textbox', { name: 'Total reserve and retention areas (ha)' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('textbox', { name: 'Total NP areas (excluding road NP areas) (ha)' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('textbox', { name: 'Additional areas with waste present (ha)' }),
      ).toBeTruthy();
      expect(screen.queryByRole('textbox', { name: 'Road permit timber mark' })).toBeNull();
      expect(screen.queryByRole('textbox', { name: 'Net waste area (ha)' })).toBeNull();
    });

    it('shouldRenderNetAndGrossOptions_forTheStartingAreaType', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      // Net/Gross lives inside the Starting area from FTA (ha) combo (no separate label).
      const typeSelect = screen.getByRole('combobox', { name: 'Starting area basis' });
      expect(Array.from((typeSelect as HTMLSelectElement).options).map(({ text }) => text)).toEqual(
        ['Net', 'Gross'],
      );

      await user.selectOptions(typeSelect, 'GROSS');
      expect((typeSelect as HTMLSelectElement).value).toBe('GROSS');
    });

    it('shouldGlueTheBasisSelectorToTheValueUnderOneLabel', () => {
      render(<Harness initialRows={[makeRow()]} />);

      const label = screen.getByText('Starting area from FTA (ha)');
      const input = screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' });

      // The design gives the combo one visible label, associated with the value.
      expect(label.tagName).toBe('LABEL');
      expect(label.getAttribute('for')).toBe(input.id);
      // Neither control repeats it: the basis label is accessible-only.
      expect(screen.getAllByText('Starting area from FTA (ha)')).toHaveLength(1);
    });

    it('shouldRenderThreeFixedRows_notOneRowPerMark', () => {
      const { container } = render(
        <Harness
          initialRows={[
            makeRow({ id: 'row-1', markLabel: '75/1AD', roadPermitMark: 'RT0001' }),
            makeRow({ id: 'row-2', markLabel: '75/2AD' }),
          ]}
        />,
      );

      // Figma 161:26449 has exactly three rows regardless of how many marks the
      // block has, so a second mark adds no row and no "Secondary mark" label.
      expect(
        container.querySelectorAll(
          '.block-area-details-card__summary-grid, .block-area-details-card__road-permit-grid, .block-area-details-card__block-area-grid',
        ),
      ).toHaveLength(3);
      expect(screen.getByText('Primary mark')).toBeTruthy();
      expect(screen.queryByText('Secondary mark')).toBeNull();
      expect(screen.getAllByText('75/1AD')).toHaveLength(1);
    });

    it('shouldOmitTheRoadPermitRow_whenNoMarkCarriesARoadPermit', () => {
      const { container } = render(<Harness initialRows={[makeRow()]} />);

      // The contract has no road-permit linkage yet, so the row stays hidden
      // rather than rendering two placeholder fields.
      expect(container.querySelectorAll('.block-area-details-card__road-permit-grid')).toHaveLength(
        0,
      );
      expect(screen.queryByText('Road permit timber mark')).toBeNull();
      expect(screen.queryByText('Net waste area (ha)')).toBeNull();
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
            makeRow({ id: 'row-1', markLabel: 'TM-A', warnings: ['FTA_NO_DATA', 'Check area'] }),
            makeRow({ id: 'row-2', markLabel: 'TM-B' }),
          ]}
        />,
      );

      // Single-card layout shows the primary (first) row.
      expect(screen.getAllByText(FTA_NO_DATA_MESSAGE)).toHaveLength(1);
      expect(screen.getByText(FTA_NO_DATA_MESSAGE)).toBeTruthy();
      expect(screen.getByText('Check area')).toBeTruthy();
      expect(screen.queryByText('FTA_NO_DATA')).toBeNull();
    });

    it('shouldKeepWarning_whenTheAreaIsEmpty', () => {
      render(<Harness initialRows={[makeRow({ warnings: ['FTA_NO_DATA'] })]} />);

      expect(screen.getByText(FTA_NO_DATA_MESSAGE)).toBeTruthy();
      expect(
        (
          screen.getByRole('textbox', {
            name: 'Total reserve and retention areas (ha)',
          }) as HTMLInputElement
        ).value,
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

      const input = screen.getByRole('textbox', { name: 'Total reserve and retention areas (ha)' });
      await user.type(input, 'abc');

      expect((input as HTMLInputElement).value).toBe('abc');
      expect(screen.getByText('Enter a number.')).toBeTruthy();
    });

    it('shouldKeepValueAndMarkInvalid_whenMoreThanThreeDecimals', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', { name: 'Total reserve and retention areas (ha)' });
      await user.type(input, '1.2345');

      expect((input as HTMLInputElement).value).toBe('1.2345');
      expect(screen.getByText('Use at most three decimals.')).toBeTruthy();
    });

    it('shouldAcceptThreeDecimals_withoutInvalidText', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      await user.type(
        screen.getByRole('textbox', { name: 'Total reserve and retention areas (ha)' }),
        '0.125',
      );

      expect(screen.queryByText('Use at most three decimals.')).toBeNull();
      expect(screen.queryByText('Enter at least 0.01.')).toBeNull();
    });

    it('shouldTreatZeroAsAValue_notAsEmpty', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', { name: 'Total reserve and retention areas (ha)' });
      await user.type(input, '0');

      expect((input as HTMLInputElement).value).toBe('0');
      expect(screen.queryByText('Enter at least 0.01.')).toBeNull();
    });

    it('shouldKeepValueAndMarkInvalid_whenNonZeroValueIsBelowMinimum', async () => {
      const user = userEvent.setup();
      render(<Harness initialRows={[makeRow()]} />);

      const input = screen.getByRole('textbox', { name: 'Total reserve and retention areas (ha)' });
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
              roadPermitMark: 'RT0001',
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

      // The summary row mirrors the form: primary mark plus the combo's basis,
      // which read-only mode previously dropped.
      expect(screen.getByText('Primary mark')).toBeTruthy();
      expect(screen.getByText('Net')).toBeTruthy();

      // Read-only mode renders text values (ReadonlyInput), not editable controls.
      expect(screen.queryByRole('combobox', { name: 'Starting area type' })).toBeNull();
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

      // Nothing entered, so the combo's basis and value plus the three
      // block-level areas all fall back to the placeholder. The road permit row
      // is absent because no mark carries one.
      expect(screen.getAllByText('--')).toHaveLength(5);
      expect(screen.queryByText('0')).toBeNull();
    });
  });

  describe('onChange contract', () => {
    it('shouldReceiveTheCompleteNextRows_whenAValueIsEdited', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<BlockAreaDetailsCard initialRows={[makeRow()]} mode="form" onChange={onChange} />);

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
