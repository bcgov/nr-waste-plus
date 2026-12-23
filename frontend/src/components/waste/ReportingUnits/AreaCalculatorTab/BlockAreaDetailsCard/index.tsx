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

/** Editable area fields rendered in the lower rows of the block card. */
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
 * The Figma stage-8 "third" numeric input is the value inside the
 * `Starting area from FTA (ha)` combo (node 174:35360, showLabel=false), not a
 * separate unlabelled field.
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
 * Block area details card (issue #1623, S8a parity).
 *
 * Renders one Figma-style 3-row card. `Primary mark` is an active-mark selector
 * over supplied rows (D-025) so secondary marks remain editable without nested
 * per-mark sections. `Starting area from FTA (ha)` is one labelled combo
 * (Net/Gross trigger + numeric input) with no separate "Starting area type"
 * label (D-026). Numeric values stay text in form state - `''` is "not entered"
 * and `0` is a value - and invalid values are kept and flagged, never clamped
 * or truncated. Read-only mode renders text values through `ReadonlyInput`.
 */
const BlockAreaDetailsCard: FC<BlockAreaDetailsCardProps> = ({ rows, mode, onChange }) => {
  const isReadOnly = mode === 'read-only';
  // Block-level control: bound to primary row (index 0) until the contract
  // exposes a block-level starting area (OQ-008).
  const primaryRow = rows[0];

  const patchRow = (rowId: string, patch: Partial<BlockAreaRow>): void => {
    onChange(rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  };

  const startingAreaInvalidText = primaryRow
    ? getAreaInvalidText(primaryRow.startingAreaHa)
    : undefined;
  const showPrefillTag =
    !!primaryRow && primaryRow.source === 'FTA_PREFILL' && primaryRow.startingAreaHa.trim() !== '';

  const getMarkLabel = (_row: BlockAreaRow, index: number): string =>
    index === 0 ? 'Primary mark' : 'Secondary mark';

  /** Renders one labelled read-only value or editable text field on the shared field grid. */
  const renderField = (
    key: string,
    id: string,
    label: string,
    value: string | null | undefined,
    onChange: (next: string) => void,
  ) => {
    const invalidText = getAreaInvalidText(value ?? '');

    return (
      <div key={key} className="block-area-details-card__field">
        {isReadOnly ? (
          <ReadonlyInput id={id} label={label}>
            {value || undefined}
          </ReadonlyInput>
        ) : (
          <TextInput
            id={id}
            labelText={label}
            value={value ?? ''}
            inputMode="decimal"
            invalid={invalidText !== undefined}
            invalidText={invalidText}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
      </div>
    );
  };

  return (
    <section className="block-area-details-card" aria-label="Block area details">
      <div className="block-area-details-card__header">
        <h2 className="block-area-details-card__title">Block area details</h2>
        <p className="block-area-details-card__helper">
          Complete all fields and click Save before leaving this tab
        </p>
      </div>

      {!primaryRow ? (
        <p className="block-area-details-card__empty">No block area rows yet.</p>
      ) : (
        <div className="block-area-details-card__form">
          <div className="block-area-details-card__row block-area-details-card__row--fta">
            <div className="block-area-details-card__field block-area-details-card__field--starting-area">
              {isReadOnly ? (
                <ReadonlyInput
                  id={`block-area-details-${primaryRow.id}-starting-area`}
                  label="Starting area from FTA (ha)"
                >
                  {primaryRow.startingAreaHa || undefined}
                </ReadonlyInput>
              ) : (
                <TextInput
                  id={`block-area-details-${primaryRow.id}-starting-area`}
                  labelText="Starting area from FTA (ha)"
                  value={primaryRow.startingAreaHa}
                  inputMode="decimal"
                  invalid={startingAreaInvalidText !== undefined}
                  invalidText={startingAreaInvalidText}
                  onChange={(event) => {
                    // Editing the prefilled value makes it manual.
                    patchRow(primaryRow.id, {
                      startingAreaHa: event.target.value,
                      source: 'MANUAL',
                    });
                  }}
                />
              )}
              {showPrefillTag ? (
                <div className="block-area-details-card__prefill">
                  <Tooltip description={FTA_PREFILL_DESCRIPTION}>
                    <Tag type="blue" size="sm" tabIndex={0}>
                      FTA prefill
                    </Tag>
                  </Tooltip>
                </div>
              ) : null}
            </div>
            {isReadOnly ? null : (
              <div className="block-area-details-card__field">
                <Select
                  id={`block-area-details-${primaryRow.id}-starting-area-type`}
                  labelText="Starting area basis"
                  value={primaryRow.startingAreaType ?? ''}
                  onChange={(event) =>
                    patchRow(primaryRow.id, {
                      startingAreaType: toStartingAreaType(event.target.value),
                    })
                  }
                >
                  <SelectItem value="NET" text="Net" />
                  <SelectItem value="GROSS" text="Gross" />
                </Select>
              </div>
            )}
          </div>

          {rows.map((row, index) => (
            <div key={row.id} className="block-area-details-card__mark-row">
              <div className="block-area-details-card__row block-area-details-card__row--mark">
                <div className="block-area-details-card__field block-area-details-card__field--mark">
                  <ReadonlyInput
                    id={`block-area-details-${row.id}-mark`}
                    label={getMarkLabel(row, index)}
                  >
                    {row.markLabel ?? undefined}
                  </ReadonlyInput>
                </div>
                <div className="block-area-details-card__field">
                  {isReadOnly ? (
                    <ReadonlyInput
                      id={`block-area-details-${row.id}-road-permit-mark`}
                      label="Road permit mark"
                    >
                      {row.roadPermitMark || undefined}
                    </ReadonlyInput>
                  ) : (
                    <TextInput
                      id={`block-area-details-${row.id}-road-permit-mark`}
                      labelText="Road permit mark"
                      value={row.roadPermitMark ?? ''}
                      onChange={(event) => patchRow(row.id, { roadPermitMark: event.target.value })}
                    />
                  )}
                </div>
                {AREA_FIELDS.map((field) =>
                  renderField(
                    field.key,
                    `block-area-details-${row.id}-${field.key}`,
                    field.label,
                    row[field.key],
                    (value) => patchRow(row.id, { [field.key]: value }),
                  ),
                )}
              </div>

              {row.warnings.includes(FTA_NO_DATA_WARNING) ? (
                <InlineNotification
                  className="block-area-details-card__warning"
                  kind="warning"
                  title={FTA_NO_DATA_MESSAGE}
                  hideCloseButton
                />
              ) : null}
              {(() => {
                const otherWarnings = [
                  ...new Set(row.warnings.filter((warning) => warning !== FTA_NO_DATA_WARNING)),
                ];
                return otherWarnings.length > 0 ? (
                  <ul className="block-area-details-card__warning-list">
                    {otherWarnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                ) : null;
              })()}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default BlockAreaDetailsCard;
