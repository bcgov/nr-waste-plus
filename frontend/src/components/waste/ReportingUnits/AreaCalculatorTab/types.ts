/**
 * Where a block area row's values came from: prefilled from FTA data or
 * entered manually in the area calculator.
 */
export type AreaSource = 'FTA_PREFILL' | 'MANUAL';

/** Basis of a starting area value: net or gross area. */
export type StartingAreaType = 'NET' | 'GROSS';

/**
 * One block area row in the area calculator view model.
 *
 * Numbers stay strings in form state; an empty string means "not entered" and
 * is never coerced to `0`. `id` is a local row key only and is never sent to
 * the server.
 */
export type BlockAreaRow = {
  /** Local row key, never sent to the server. */
  id: string;
  /** Block mark sequence number, when the payload provides one. */
  blockMarkSequenceNo: number | null;
  /** Human-readable mark label, when the payload provides one. */
  markLabel: string | null;
  /** Where the row's values came from. */
  source: AreaSource;
  /** Starting area as numeric text in form state; `''` means not entered. */
  startingAreaHa: string;
  /** Calculated area as numeric text, once calculated. */
  areaHa?: string;
  /** Net waste area as numeric text; `null` when the payload has no value. */
  netWasteAreaHa?: string | null;
  /** Road permit mark label; `''` means not provided. */
  roadPermitMark?: string;
  /** Starting area basis chosen in the Net/Gross option menu; `''` means not chosen. */
  startingAreaType?: StartingAreaType | '';
  /** Total reserve and retention areas (ha) as numeric text; `''` means not entered. */
  totalReserveAndRetentionAreaHa?: string;
  /** Total NP areas excluding road NP areas (ha) as numeric text; `''` means not entered. */
  totalNpAreaHa?: string;
  /** Additional areas with waste present (ha) as numeric text; `''` means not entered. */
  additionalAreasWithWastePresentHa?: string;
  /** Data or validation warnings attached to this row. */
  warnings: readonly string[];
};

/** One road section row in the area calculator view model (form state, all strings). */
export type RoadSectionRow = {
  /** Local row key, never sent to the server. */
  id: string;
  /** Road name or identifier. */
  roadName: string;
  /** Whether the road is accounted for in the starting area. */
  accountedForInStartingArea: string;
  /** Cutting authority mark sequence number. */
  cuttingAuthorityMarkSequenceNo: string;
  /** Section start in metres, as numeric text. */
  sectionStartM: string;
  /** Section end in metres, as numeric text. */
  sectionEndM: string;
  /** One-sided or two-sided road designation. */
  oneSidedOrTwoSided: string;
  /** Road surface status. */
  roadSurfaceStatus: string;
};

/**
 * Road width values shown by the area calculator. Numeric text in form state;
 * `''` means not entered and is never coerced to `0`.
 */
export type RoadWidths = {
  /** Average built road surface width in metres. */
  averageBuiltRoadSurfaceWidthM: string;
  /** Total external road row width in metres. */
  totalExternalRoadRowWidthM: string;
  /** Total internal road permit row width in metres. */
  totalInternalRoadPermitRowWidthM: string;
};

/**
 * Typed view model for the Area calculator tab.
 *
 * - `mode` is the interim form/read-only seam resolved from the block
 *   lifecycle fields (see `resolveAreaCalculatorMode` in `./index.tsx`).
 * - Rows are empty-safe: an empty array and empty-string widths render
 *   without crashing.
 */
export type AreaCalculatorModel = {
  /** Block area rows. */
  blockRows: readonly BlockAreaRow[];
  /** Road section rows. */
  roadSections: readonly RoadSectionRow[];
  /** Road width values. */
  roadWidths: RoadWidths;
  /**
   * Backend-precomputed total net waste area (ha). Absent or `null` when the
   * server has no total; the tab then renders `-`.
   */
  totalNetWasteAreaHa?: number | null;
  /** Whether the tab renders editable form controls or read-only values. */
  mode: 'form' | 'read-only';
};
