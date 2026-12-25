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

/**
 * Visible label of the starting-area combo box (Figma node 149:35489). It names
 * the whole field, so neither control inside the combo repeats it visibly.
 */
export const STARTING_AREA_LABEL = 'Starting area from FTA (ha)';

/**
 * Accessible name of the combo's Net/Gross selector. The design gives it no
 * visible label (node 149:35491 is the combo's left half), so the label is
 * visually hidden and only carries the control's accessible name.
 */
export const STARTING_AREA_BASIS_LABEL = 'Starting area basis';

/** Label of the block's primary mark, which sits in the card's summary row. */
export const PRIMARY_MARK_LABEL = 'Primary mark';

/** Maximum number of decimals accepted by an area input. */
export const MAX_AREA_DECIMALS = 3;

/** Smallest non-zero area accepted by an area input, in hectares. */
export const MIN_AREA_HA = 0.01;

/** Non-negative decimal text: no sign, no exponent. */
export const AREA_VALUE_PATTERN = /^\d+(?:\.\d+)?$/;

/**
 * Editable block-level area fields, rendered as the card's third row.
 *
 * Figma node `161:26463` shows exactly these three, and they are the only
 * controls in the card carrying the `Input text` placeholder - every other
 * field in the frame displays a populated value.
 */
export type BlockAreaFieldKey =
  'totalReserveAndRetentionAreaHa' | 'totalNpAreaHa' | 'additionalAreasWithWastePresentHa';

/** One editable block-level area field and its captured design label. */
export type BlockAreaField = {
  readonly key: BlockAreaFieldKey;
  readonly label: string;
};

/** Block-level area fields in captured design order (node `161:26463`). */
export const BLOCK_AREA_FIELDS: readonly BlockAreaField[] = [
  { key: 'totalReserveAndRetentionAreaHa', label: 'Total reserve and retention areas (ha)' },
  { key: 'totalNpAreaHa', label: 'Total NP areas (excluding road NP areas) (ha)' },
  { key: 'additionalAreasWithWastePresentHa', label: 'Additional areas with waste present (ha)' },
];

/**
 * Label of the road permit's timber mark, read-only in the card's second row
 * (Figma node `161:26779`).
 */
export const ROAD_PERMIT_MARK_LABEL = 'Road permit timber mark';

/**
 * Label of the net waste area shown beside the road permit mark, read-only
 * (Figma node `174:35593`). The frame gives it no input affordance: the value
 * belongs to the mark, not to this card.
 */
export const NET_WASTE_AREA_LABEL = 'Net waste area (ha)';
