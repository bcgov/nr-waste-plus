import { Tag } from '@carbon/react';
import { type FC } from 'react';

import type { AreaCalculatorModel, BlockAreaRow } from './types';
import type { BlockDetailsDto, WasteAssessmentAreaSummaryDto } from '@/types/reportingUnit.types';

import './index.scss';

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
 * number and no starting area, so `blockMarkSequenceNo` stays `null` and
 * `startingAreaHa` stays `''` (not entered) instead of being guessed. Rows are
 * server-prefilled data, hence `FTA_PREFILL`; nothing is editable yet.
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
  mode: resolveAreaCalculatorMode(block),
});

/**
 * Area calculator tab shell (issue #1622).
 *
 * Renders the typed view model: the mode seam (form vs read-only), the block
 * area rows, the road sections and the road widths. Card contents, the total
 * card, footer navigation and persistence are delivered by follow-up issues;
 * this shell proves the model renders empty-safe and read-only-safe.
 */
const AreaCalculatorTab: FC<AreaCalculatorTabProps> = ({ model }) => {
  const isReadOnly = model.mode === 'read-only';

  return (
    <div className="area-calculator-tab">
      <div className="area-calculator-tab__header">
        <h2 className="area-calculator-tab__title">Area calculator</h2>
        <Tag type={isReadOnly ? 'gray' : 'blue'} size="sm">
          {isReadOnly ? 'Read only' : 'Editable'}
        </Tag>
      </div>
      <section className="area-calculator-tab__section" aria-label="Block area">
        <h3 className="area-calculator-tab__section-title">Block area</h3>
        {model.blockRows.length === 0 ? (
          <p className="area-calculator-tab__empty">No block area rows yet.</p>
        ) : (
          <ul className="area-calculator-tab__rows" aria-label="Block area rows">
            {model.blockRows.map((row) => (
              <li key={row.id} className="area-calculator-tab__row">
                <span className="area-calculator-tab__row-label">
                  {row.markLabel ?? 'Unlabelled mark'}
                </span>
                <span className="area-calculator-tab__row-value">
                  {row.netWasteAreaHa ?? '-'} ha net waste
                </span>
                {row.warnings.map((warning, index) => (
                  <span key={`${row.id}-${index}`} className="area-calculator-tab__warning">
                    {warning}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="area-calculator-tab__section" aria-label="Road sections">
        <h3 className="area-calculator-tab__section-title">Road sections</h3>
        {model.roadSections.length === 0 ? (
          <p className="area-calculator-tab__empty">No road sections yet.</p>
        ) : (
          <ul className="area-calculator-tab__rows" aria-label="Road section rows">
            {model.roadSections.map((section) => (
              <li key={section.id} className="area-calculator-tab__row">
                <span className="area-calculator-tab__row-label">{section.roadName || '-'}</span>
                <span className="area-calculator-tab__row-value">
                  {section.sectionStartM || '-'}–{section.sectionEndM || '-'} m
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="area-calculator-tab__section" aria-label="Road widths">
        <h3 className="area-calculator-tab__section-title">Road widths</h3>
        <dl className="area-calculator-tab__widths">
          <div className="area-calculator-tab__width">
            <dt>Average built road surface width (m)</dt>
            <dd>{model.roadWidths.averageBuiltRoadSurfaceWidthM || '-'}</dd>
          </div>
          <div className="area-calculator-tab__width">
            <dt>Total external road row width (m)</dt>
            <dd>{model.roadWidths.totalExternalRoadRowWidthM || '-'}</dd>
          </div>
          <div className="area-calculator-tab__width">
            <dt>Total internal road permit row width (m)</dt>
            <dd>{model.roadWidths.totalInternalRoadPermitRowWidthM || '-'}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
};

export default AreaCalculatorTab;
