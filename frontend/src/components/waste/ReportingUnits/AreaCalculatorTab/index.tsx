import { Tag, Tooltip } from '@carbon/react';
import { useState, type FC } from 'react';

import ReadonlyInput from '@/components/Form/ReadonlyInput';

import BlockAreaDetailsCard from './BlockAreaDetailsCard';
import RoadAreaDetailsCard from './RoadAreaDetailsCard';

import type { RoadSelectOption } from './RoadSectionsTable';
import type { AreaCalculatorModel, BlockAreaRow, RoadSectionRow, RoadWidths } from './types';
import type { BlockDetailsDto, WasteAssessmentAreaSummaryDto } from '@/types/reportingUnit.types';

import './index.scss';

/**
 * Advisory-qualifier tooltip copy for the total. Interim wording; design owns
 * the final copy.
 */
const TOTAL_ADVISORY_DESCRIPTION = 'Value is calculated and may change after save.';

/** Non-negative decimal text: no sign, no exponent. */
const NET_WASTE_VALUE_PATTERN = /^\d+(?:\.\d+)?$/;

/**
 * Rounds a value to three decimals for display.
 *
 * @param value - Raw value in hectares.
 * @returns The value rounded to three decimals.
 */
const roundToThreeDecimals = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Formats a total for display.
 *
 * @param value - Total in hectares, or absent when there is no total.
 * @returns `-` when absent, otherwise the value with at most three decimals.
 */
const formatTotal = (value: number | null | undefined): string =>
  value === null || value === undefined ? '-' : String(roundToThreeDecimals(value));

/**
 * Sums the block rows' net waste areas for the advisory client-side total.
 *
 * Empty and invalid text is never coerced to `0`: any row without a valid
 * non-negative number makes the total unavailable (`undefined`), so the
 * display falls back to `-`.
 *
 * @param rows - Block area rows in form state.
 * @returns The summed net waste area, or `undefined` when a row is not a
 *   valid number.
 */
const sumNetWasteAreas = (rows: readonly BlockAreaRow[]): number | undefined => {
  let sum = 0;

  for (const row of rows) {
    const text = row.netWasteAreaHa?.trim() ?? '';

    if (text === '' || !NET_WASTE_VALUE_PATTERN.test(text)) {
      return undefined;
    }

    sum += Number(text);
  }

  return sum;
};

/**
 * Content key for a block rows array.
 *
 * The page rebuilds the model on every render, so identity comparison would
 * always differ; rows are plain data, so serializing them is enough to tell
 * "still the model" from "edited in this tab".
 *
 * @param rows - Block area rows.
 * @returns A stable string for the rows' content.
 */
const toBlockRowsKey = (rows: readonly BlockAreaRow[]): string => JSON.stringify(rows);

/** Block-details fields the Area calculator shell reads. */
export type AreaCalculatorBlockInput = Pick<
  BlockDetailsDto,
  'state' | 'draft' | 'isLegacy' | 'wasteAssessmentAreaSummary'
>;

/** Props for the Area calculator tab shell. */
export interface AreaCalculatorTabProps {
  /** Complete typed view model for the tab shell. */
  readonly model: AreaCalculatorModel;
}

/**
 * Resolves the interim area-calculator mode from the block lifecycle fields.
 *
 * Rule (interim): legacy blocks are always read-only; otherwise the form is
 * editable only in the states where the submitter may edit the block
 * (`DRAFT`, `REJECTED`, mirroring the SUBMITTER editable states of the backend
 * lifecycle matrix) and everything else fails closed to read-only. A missing
 * state stays editable only while the block is a draft. Role-dependent
 * editability (AREA/DISTRICT/ADMIN) lands with the lifecycle work; replace
 * this rule when the API exposes an editability flag.
 *
 * @param block - Block lifecycle fields (`state`, `draft`, `isLegacy`).
 * @returns The resolved tab mode.
 */
export const resolveAreaCalculatorMode = ({
  state,
  draft,
  isLegacy,
}: Pick<BlockDetailsDto, 'state' | 'draft' | 'isLegacy'>): AreaCalculatorModel['mode'] => {
  if (isLegacy) {
    return 'read-only';
  }

  const normalizedState = state?.trim().toUpperCase();

  if (!normalizedState) {
    return draft ? 'form' : 'read-only';
  }

  return normalizedState === 'DRAFT' || normalizedState === 'REJECTED' ? 'form' : 'read-only';
};

/**
 * Converts a numeric payload value to form-state text.
 *
 * @param value - Numeric value from the payload.
 * @returns The value as text, or `null` when the payload has no value.
 */
const toNumericText = (value: number | null | undefined): string | null =>
  value === null || value === undefined ? null : String(value);

/**
 * Adapts the waste assessment area summary into block area rows.
 *
 * Contract gaps isolated here: the summary carries no block mark sequence
 * number, no starting area, no road permit mark and no per-mark reserve/NP/
 * additional areas, so those stay empty (`null` for the sequence number, `''`
 * for numeric text meaning "not entered") instead of being guessed. Rows are
 * server-prefilled data, hence `FTA_PREFILL`; the starting area is empty until
 * the FTA prefill lands (spike #1629), so no prefill tag renders yet.
 *
 * @param summary - Waste assessment area summary from the block-details payload.
 * @returns One row per prefilled mark, or an empty array when there is no summary.
 */
const buildBlockRows = (
  summary: WasteAssessmentAreaSummaryDto | null | undefined,
): BlockAreaRow[] => {
  if (!summary) {
    return [];
  }

  const marks = [...(summary.primary ? [summary.primary] : []), ...(summary.secondary ?? [])];

  return marks.map((mark, index) => ({
    id: `fta-${index}-${mark.timberMarkId ?? 'unlabelled'}`,
    blockMarkSequenceNo: null,
    markLabel: mark.timberMarkId ?? null,
    // Provenance is provisional: the payload does not expose the row source
    // yet, so prefill is assumed until the contract carries it.
    source: 'FTA_PREFILL',
    startingAreaHa: '',
    netWasteAreaHa: toNumericText(mark.netWasteAreaHa),
    roadPermitMark: '',
    startingAreaType: '',
    totalReserveAndRetentionAreaHa: '',
    totalNpAreaHa: '',
    additionalAreasWithWastePresentHa: '',
    warnings: mark.timberMarkId ? [] : ['Timber mark is not available for this FTA prefill row.'],
  }));
};

/**
 * Adapts a block-details response into the Area calculator view model.
 *
 * This is the single adapter between the API contract and the tab's typed
 * model. Contract gaps stay isolated here: block details carry no road
 * sections or road widths yet, so those stay empty (`[]`, `''` widths meaning
 * not entered) rather than being fabricated.
 *
 * @param block - Block-details fields consumed by the tab.
 * @returns The typed Area calculator view model.
 */
export const buildAreaCalculatorModel = (block: AreaCalculatorBlockInput): AreaCalculatorModel => ({
  blockRows: buildBlockRows(block.wasteAssessmentAreaSummary),
  roadSections: [],
  roadWidths: {
    averageBuiltRoadSurfaceWidthM: '',
    totalExternalRoadRowWidthM: '',
    totalInternalRoadPermitRowWidthM: '',
  },
  totalNetWasteAreaHa: block.wasteAssessmentAreaSummary?.totalNetWasteAreaHa ?? null,
  mode: resolveAreaCalculatorMode(block),
});

/**
 * Area calculator tab (issues #1622, #1625).
 *
 * Renders the typed view model in design order: the block area details card
 * (#1623), the road area details card (#1624) and the advisory total. The
 * server total shows on load; once the block rows diverge from the model (an
 * edit or add), the total is recalculated in the frontend from the rows' net
 * waste values. The total is always qualified as advisory. The page action row
 * owns Back/Next/Save, so the tab renders no footer. Block area and road edits
 * stay in local state seeded from the model - the page keys this tab per
 * block, so a block change remounts and reseeds it.
 */
const AreaCalculatorTab: FC<AreaCalculatorTabProps> = ({ model }) => {
  const isReadOnly = model.mode === 'read-only';
  const [blockRows, setBlockRows] = useState<BlockAreaRow[]>(() => [...model.blockRows]);
  const [roadSections, setRoadSections] = useState<RoadSectionRow[]>(() => [...model.roadSections]);
  const [roadWidths, setRoadWidths] = useState<RoadWidths>(() => ({ ...model.roadWidths }));

  // D-016: the server total is authoritative until the rows change; after an
  // edit or add the frontend recalculates from the row net-waste values.
  const blockRowsDivergedFromModel = toBlockRowsKey(blockRows) !== toBlockRowsKey(model.blockRows);
  const totalNetWasteAreaHa = blockRowsDivergedFromModel
    ? sumNetWasteAreas(blockRows)
    : model.totalNetWasteAreaHa;
  const totalText = formatTotal(totalNetWasteAreaHa);

  // Cutting authority options are the block marks available to this tab. The
  // payload may omit the mark sequence number, so the mark label is the
  // fallback value; the label is always the visible option text.
  const cuttingAuthorityOptions: RoadSelectOption[] = [];
  const seenCuttingAuthorities = new Set<string>();
  for (const row of blockRows) {
    const label = row.markLabel?.trim();

    if (!label) {
      continue;
    }

    const value = row.blockMarkSequenceNo === null ? label : String(row.blockMarkSequenceNo);

    if (seenCuttingAuthorities.has(value)) {
      continue;
    }

    seenCuttingAuthorities.add(value);
    cuttingAuthorityOptions.push({ value, label });
  }

  return (
    <div className="area-calculator-tab">
      <div className="area-calculator-tab__header">
        <h2 className="area-calculator-tab__title">Area calculator</h2>
        <Tag type={isReadOnly ? 'gray' : 'blue'} size="sm">
          {isReadOnly ? 'Read only' : 'Editable'}
        </Tag>
      </div>
      <section className="area-calculator-tab__section" aria-label="Block area details">
        <h3 className="area-calculator-tab__section-title">Block area details</h3>
        <p className="area-calculator-tab__helper">
          Complete all fields and click Save before leaving this tab
        </p>
        {blockRows.length === 0 ? (
          <p className="area-calculator-tab__empty">No block area rows yet.</p>
        ) : (
          <BlockAreaDetailsCard rows={blockRows} mode={model.mode} onChange={setBlockRows} />
        )}
      </section>
      <section className="area-calculator-tab__section" aria-label="Road area details">
        <RoadAreaDetailsCard
          sections={roadSections}
          widths={roadWidths}
          mode={model.mode}
          cuttingAuthorityOptions={cuttingAuthorityOptions}
          onSectionsChange={setRoadSections}
          onWidthsChange={setRoadWidths}
        />
      </section>
      <section className="area-calculator-tab__section" aria-label="Total">
        <div className="area-calculator-tab__section-header">
          <h3 className="area-calculator-tab__section-title">Total</h3>
          <Tooltip description={TOTAL_ADVISORY_DESCRIPTION}>
            <Tag type="gray" size="sm" tabIndex={0}>
              Advisory
            </Tag>
          </Tooltip>
        </div>
        <ReadonlyInput id="area-calculator-total" label="Total net waste area (ha)" isNumber>
          {totalText}
        </ReadonlyInput>
      </section>
    </div>
  );
};

export default AreaCalculatorTab;
