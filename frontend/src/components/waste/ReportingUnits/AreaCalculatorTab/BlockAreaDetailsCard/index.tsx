import { InlineNotification, Select, SelectItem, Tag, TextInput, Tooltip } from '@carbon/react';
import { type FC } from 'react';

import ReadonlyInput from '@/components/Form/ReadonlyInput';

import './index.scss';

import type { AreaCalculatorModel, BlockAreaRow, StartingAreaType } from '../types';

/** Warning token sent by the API when FTA data is unavailable for a row; never displayed. */
const FTA_NO_DATA_WARNING = 'FTA_NO_DATA';

/**
 * Visible warning copy for {@link FTA_NO_DATA_WARNING}. Interim wording; design
 * owns the final copy.
 */
const FTA_NO_DATA_MESSAGE =
  'FTA data is not available for this row. Enter the area manually or try again later.';

/**
 * Accessible description of the `FTA prefill` provenance tag. Interim wording;
 * design owns the final copy.
 */
const FTA_PREFILL_DESCRIPTION =
  'Starting area was prefilled from FTA. Editing it makes the value manual.';

/** Maximum number of decimals accepted by an area input. */
const MAX_AREA_DECIMALS = 3;

/** Smallest non-zero area accepted by an area input, in hectares. */
const MIN_AREA_HA = 0.01;

/** Non-negative decimal text: no sign, no exponent. */
const AREA_VALUE_PATTERN = /^\d+(?:\.\d+)?$/;

/** Editable area fields a block area row carries. */
type AreaFieldKey =
  | 'netWasteAreaHa'
  | 'totalReserveAndRetentionAreaHa'
  | 'totalNpAreaHa'
  | 'additionalAreasWithWastePresentHa';

/** One editable area field and its captured design label. */
type AreaField = {
  readonly key: AreaFieldKey;
  readonly label: string;
};

/**
 * Editable area fields in captured design order.
 *
 * The design's third area input exposes no label, so it is not part of this
 * list; see the TODO in the component markup.
 */
const AREA_FIELDS: readonly AreaField[] = [
  { key: 'netWasteAreaHa', label: 'Net waste area (ha)' },
  { key: 'totalReserveAndRetentionAreaHa', label: 'Total reserve and retention areas (ha)' },
  { key: 'totalNpAreaHa', label: 'Total NP areas (excluding road NP areas) (ha)' },
  { key: 'additionalAreasWithWastePresentHa', label: 'Additional areas with waste present (ha)' },
];

/**
 * Validates an area value in numeric-text form without changing it.
 *
 * Empty text means "not entered" and is never invalid. `0` is a real value,
 * not empty. Values must be non-negative numbers with at most three decimals,
 * and a non-zero value below {@link MIN_AREA_HA} is invalid. The value itself
 * is never clamped or truncated - the caller only flags it.
 *
 * @param value - Area value exactly as typed.
 * @returns Invalid text when the value is invalid; `undefined` when valid or empty.
 */
export const getAreaInvalidText = (value: string): string | undefined => {
  const trimmed = value.trim();

  if (trimmed === '') {
    return undefined;
  }

  if (!AREA_VALUE_PATTERN.test(trimmed)) {
    return 'Enter a number.';
  }

  const [, decimals = ''] = trimmed.split('.');

  if (decimals.length > MAX_AREA_DECIMALS) {
    return 'Use at most three decimals.';
  }

  const numeric = Number(trimmed);

  if (numeric !== 0 && numeric < MIN_AREA_HA) {
    return 'Enter at least 0.01.';
  }

  return undefined;
};

/**
 * Narrows a dropdown value to a starting area basis.
 *
 * @param value - Raw option value from the Net/Gross option menu.
 * @returns The matching basis, or `''` when the placeholder is selected.
 */
const toStartingAreaType = (value: string): StartingAreaType | '' =>
  value === 'NET' || value === 'GROSS' ? value : '';

/** Props for the Block area details card. */
export interface BlockAreaDetailsCardProps {
  /** Block area rows from the Area calculator tab view model. */
  readonly rows: readonly BlockAreaRow[];
  /** Whether the card renders editable controls or read-only values. */
  readonly mode: AreaCalculatorModel['mode'];
  /** Receives the complete next rows array after any edit. */
  readonly onChange: (rows: BlockAreaRow[]) => void;
}

/**
 * Block area details card (issue #1623).
 *
 * Renders the captured design fields for every block area row: the FTA
 * starting area with its Net/Gross option menu and provenance tag, the mark
 * identifiers, and the per-mark area inputs. Numeric values stay text in form
 * state - `''` is "not entered" and `0` is a value - and invalid values are
 * kept and flagged, never clamped or truncated. Read-only mode renders text
 * values through `ReadonlyInput` and no editable control.
 *
 * FTA prefill is not wired yet (spike #1629): the starting area starts empty
 * and manual with no prefill tag, while the `FTA_PREFILL` tag/tooltip treatment
 * is already implemented for rows that carry it.
 */
const BlockAreaDetailsCard: FC<BlockAreaDetailsCardProps> = ({ rows, mode, onChange }) => {
  const isReadOnly = mode === 'read-only';

  const patchRow = (rowId: string, patch: Partial<BlockAreaRow>): void => {
    onChange(rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  };

  return (
    <div className="block-area-details-card">
      {rows.map((row) => {
        const hasFtaNoData = row.warnings.includes(FTA_NO_DATA_WARNING);
        const otherWarnings = [
          ...new Set(row.warnings.filter((warning) => warning !== FTA_NO_DATA_WARNING)),
        ];
        // A tag on an empty starting area would claim a prefill that is not
        // there, so provenance is only shown once a value exists.
        const showPrefillTag = row.source === 'FTA_PREFILL' && row.startingAreaHa.trim() !== '';
        const startingAreaInvalidText = getAreaInvalidText(row.startingAreaHa);

        return (
          <section
            key={row.id}
            className="block-area-details-card__row"
            aria-label={`Block area details for ${row.markLabel ?? 'unlabelled mark'}`}
          >
            <div className="block-area-details-card__starting-area">
              {isReadOnly ? (
                <ReadonlyInput
                  id={`block-area-details-${row.id}-starting-area`}
                  label="Starting area from FTA (ha)"
                >
                  {row.startingAreaHa || undefined}
                </ReadonlyInput>
              ) : (
                <div className="block-area-details-card__starting-area-input">
                  <TextInput
                    id={`block-area-details-${row.id}-starting-area`}
                    labelText="Starting area from FTA (ha)"
                    value={row.startingAreaHa}
                    inputMode="decimal"
                    invalid={startingAreaInvalidText !== undefined}
                    invalidText={startingAreaInvalidText}
                    onChange={(event) => {
                      // Editing the prefilled value makes it manual.
                      patchRow(row.id, { startingAreaHa: event.target.value, source: 'MANUAL' });
                    }}
                  />
                </div>
              )}
              <div className="block-area-details-card__starting-area-type">
                <Select
                  id={`block-area-details-${row.id}-starting-area-type`}
                  labelText="Starting area type"
                  hideLabel
                  // Read-only mode renders the dropdown read-only (aria-readonly,
                  // cannot open or change) and drops the change handler entirely.
                  readOnly={isReadOnly}
                  value={row.startingAreaType ?? ''}
                  onChange={
                    isReadOnly
                      ? undefined
                      : (event) =>
                          patchRow(row.id, {
                            startingAreaType: toStartingAreaType(event.target.value),
                          })
                  }
                >
                  <SelectItem value="" text="Select" />
                  <SelectItem value="NET" text="Net" />
                  <SelectItem value="GROSS" text="Gross" />
                </Select>
              </div>
              {showPrefillTag ? (
                <Tooltip description={FTA_PREFILL_DESCRIPTION}>
                  <Tag type="blue" size="sm" tabIndex={0}>
                    FTA prefill
                  </Tag>
                </Tooltip>
              ) : null}
            </div>
            <div className="block-area-details-card__fields">
              <ReadonlyInput id={`block-area-details-${row.id}-primary-mark`} label="Primary mark">
                {row.markLabel ?? undefined}
              </ReadonlyInput>
              <ReadonlyInput
                id={`block-area-details-${row.id}-road-permit-mark`}
                label="Road permit mark"
              >
                {row.roadPermitMark || undefined}
              </ReadonlyInput>
              {AREA_FIELDS.map((field) => {
                const value = row[field.key] ?? '';
                const invalidText = getAreaInvalidText(value);
                const inputId = `block-area-details-${row.id}-${field.key}`;

                return isReadOnly ? (
                  <ReadonlyInput key={field.key} id={inputId} label={field.label}>
                    {value || undefined}
                  </ReadonlyInput>
                ) : (
                  <TextInput
                    key={field.key}
                    id={inputId}
                    labelText={field.label}
                    value={value}
                    inputMode="decimal"
                    invalid={invalidText !== undefined}
                    invalidText={invalidText}
                    onChange={(event) => patchRow(row.id, { [field.key]: event.target.value })}
                  />
                );
              })}
              {/* TODO(#1623): the design's third area input has no label. Omitted until this issue provides one; never render a guessed label. */}
            </div>
            {hasFtaNoData ? (
              <InlineNotification
                className="block-area-details-card__warning"
                kind="warning"
                title={FTA_NO_DATA_MESSAGE}
                hideCloseButton
              />
            ) : null}
            {otherWarnings.length > 0 ? (
              <ul className="block-area-details-card__warning-list">
                {otherWarnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
          </section>
        );
      })}
    </div>
  );
};

export default BlockAreaDetailsCard;
