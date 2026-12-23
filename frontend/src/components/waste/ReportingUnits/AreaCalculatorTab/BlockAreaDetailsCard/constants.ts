/** Warning token sent by the API when FTA data is unavailable for a row; never displayed. */
export const FTA_NO_DATA_WARNING = 'FTA_NO_DATA';

/**
 * Visible warning copy for {@link FTA_NO_DATA_WARNING}. Interim wording; design
 * owns the final copy.
 */
export const FTA_NO_DATA_MESSAGE =
  'FTA data is not available for this row. Enter the area manually or try again later.';

/**
 * Accessible description of the `FTA prefill` provenance tag. Interim wording;
 * design owns the final copy.
 */
export const FTA_PREFILL_DESCRIPTION =
  'Starting area was prefilled from FTA. Editing it makes the value manual.';

/** Maximum number of decimals accepted by an area input. */
export const MAX_AREA_DECIMALS = 3;

/** Smallest non-zero area accepted by an area input, in hectares. */
export const MIN_AREA_HA = 0.01;

/** Non-negative decimal text: no sign, no exponent. */
export const AREA_VALUE_PATTERN = /^\d+(?:\.\d+)?$/;

/** Editable area fields rendered in the card's mark rows. */
export type AreaFieldKey =
  | 'netWasteAreaHa'
  | 'totalReserveAndRetentionAreaHa'
  | 'totalNpAreaHa'
  | 'additionalAreasWithWastePresentHa';

/** One editable area field and its captured design label. */
export type AreaField = {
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
export const AREA_FIELDS: readonly AreaField[] = [
  { key: 'netWasteAreaHa', label: 'Net waste area (ha)' },
  { key: 'totalReserveAndRetentionAreaHa', label: 'Total reserve and retention areas (ha)' },
  { key: 'totalNpAreaHa', label: 'Total NP areas (excluding road NP areas) (ha)' },
  { key: 'additionalAreasWithWastePresentHa', label: 'Additional areas with waste present (ha)' },
];
