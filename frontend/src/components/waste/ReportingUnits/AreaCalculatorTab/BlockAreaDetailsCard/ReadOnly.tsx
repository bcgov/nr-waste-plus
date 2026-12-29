import { Column, Grid, InlineNotification, Tag, Tooltip } from '@carbon/react';
import { type FC } from 'react';

import ReadonlyInput from '@/components/Form/ReadonlyInput';

import {
  BLOCK_AREA_FIELDS,
  FTA_NO_DATA_MESSAGE,
  FTA_NO_DATA_WARNING,
  FTA_PREFILL_DESCRIPTION,
  NET_WASTE_AREA_LABEL,
  PRIMARY_MARK_LABEL,
  ROAD_PERMIT_MARK_LABEL,
  STARTING_AREA_BASIS_LABEL,
  STARTING_AREA_LABEL,
} from './constants';
import BlockAreaDetailsHeader from './Header';
import { toStartingAreaTypeLabel } from './utils';

import type { BlockAreaDetailsReadOnlyProps } from './types';

/**
 * Read-only Block-area details view: renders the supplied rows through
 * {@link ReadonlyInput} with no edit affordances and no form state, mirroring
 * the first-tab read-only twins. Empty values show the `ReadonlyInput`
 * placeholder; they are never coerced to `0`.
 *
 * Follows the same three fixed rows as the form twin (Figma node `161:26449`),
 * including the starting-area basis, which this mode previously dropped. The
 * road permit row renders only when a row carries a road permit mark.
 */
export const BlockAreaDetailsReadOnly: FC<BlockAreaDetailsReadOnlyProps> = ({ initialRows }) => {
  const primaryRow = initialRows[0];
  const showPrefillTag =
    !!primaryRow && primaryRow.source === 'FTA_PREFILL' && primaryRow.startingAreaHa.trim() !== '';

  if (!primaryRow) {
    return (
      <section className="block-area-details-card" aria-labelledby="block-area-details-heading">
        <BlockAreaDetailsHeader />
        <p className="block-area-details-card__empty">No block area rows yet.</p>
      </section>
    );
  }

  const hasFtaNoData = initialRows.some((row) => row.warnings.includes(FTA_NO_DATA_WARNING));
  const roadPermitRow = initialRows.find((row) => row.roadPermitMark?.trim());
  const otherWarnings = [
    ...new Set(
      initialRows.flatMap((row) =>
        row.warnings.filter((warning) => warning !== FTA_NO_DATA_WARNING),
      ),
    ),
  ];

  return (
    <section className="block-area-details-card" aria-labelledby="block-area-details-heading">
      <BlockAreaDetailsHeader />

      <Grid className="block-area-details-card__summary-grid" withRowGap>
        <Column max={2} xlg={2} lg={3} md={3} sm={4}>
          <ReadonlyInput id={`block-area-details-${primaryRow.id}-mark`} label={PRIMARY_MARK_LABEL}>
            {primaryRow.markLabel ?? undefined}
          </ReadonlyInput>
        </Column>
        <Column max={4} xlg={4} lg={5} md={5} sm={4}>
          <div className="block-area-details-card__combo">
            <span
              className="block-area-details-card__combo-label"
              id={`block-area-details-${primaryRow.id}-starting-area-label`}
            >
              {STARTING_AREA_LABEL}
            </span>
            <div className="block-area-details-card__combo-row">
              <ReadonlyInput
                id={`block-area-details-${primaryRow.id}-starting-area-type`}
                label={STARTING_AREA_BASIS_LABEL}
                displayLabel={false}
              >
                {toStartingAreaTypeLabel(primaryRow.startingAreaType ?? '')}
              </ReadonlyInput>
              <ReadonlyInput
                id={`block-area-details-${primaryRow.id}-starting-area`}
                label={STARTING_AREA_LABEL}
                displayLabel={false}
              >
                {primaryRow.startingAreaHa || undefined}
              </ReadonlyInput>
            </div>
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
        </Column>
      </Grid>

      {roadPermitRow ? (
        <Grid className="block-area-details-card__road-permit-grid" withRowGap>
          <Column max={4} xlg={4} lg={5} md={5} sm={4}>
            <ReadonlyInput
              id={`block-area-details-${roadPermitRow.id}-road-permit-mark`}
              label={ROAD_PERMIT_MARK_LABEL}
            >
              {roadPermitRow.roadPermitMark || undefined}
            </ReadonlyInput>
          </Column>
          <Column max={4} xlg={4} lg={5} md={5} sm={4}>
            <ReadonlyInput
              id={`block-area-details-${roadPermitRow.id}-net-waste-area`}
              label={NET_WASTE_AREA_LABEL}
            >
              {roadPermitRow.netWasteAreaHa || undefined}
            </ReadonlyInput>
          </Column>
        </Grid>
      ) : null}

      <Grid className="block-area-details-card__block-area-grid" withRowGap>
        {BLOCK_AREA_FIELDS.map((areaField) => (
          <Column key={areaField.key} max={4} xlg={4} lg={5} md={5} sm={4}>
            <ReadonlyInput
              id={`block-area-details-${primaryRow.id}-${areaField.key}`}
              label={areaField.label}
            >
              {primaryRow[areaField.key] || undefined}
            </ReadonlyInput>
          </Column>
        ))}
      </Grid>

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
};

export default BlockAreaDetailsReadOnly;
