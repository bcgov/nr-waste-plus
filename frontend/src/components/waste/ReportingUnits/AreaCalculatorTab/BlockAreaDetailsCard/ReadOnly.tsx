import { Column, Grid, InlineNotification, Tag, Tooltip } from '@carbon/react';
import { type FC } from 'react';

import ReadonlyInput from '@/components/Form/ReadonlyInput';

import {
  AREA_FIELDS,
  FTA_NO_DATA_MESSAGE,
  FTA_NO_DATA_WARNING,
  FTA_PREFILL_DESCRIPTION,
} from './constants';
import BlockAreaDetailsHeader from './Header';

import type { BlockAreaDetailsReadOnlyProps } from './types';

/**
 * Read-only Block-area details view: renders the supplied rows through
 * {@link ReadonlyInput} with no edit affordances and no form state, mirroring
 * the first-tab read-only twins. Empty values show the `ReadonlyInput`
 * placeholder; they are never coerced to `0`.
 */
export const BlockAreaDetailsReadOnly: FC<BlockAreaDetailsReadOnlyProps> = ({ initialRows }) => {
  const primaryRow = initialRows[0];
  const showPrefillTag =
    !!primaryRow && primaryRow.source === 'FTA_PREFILL' && primaryRow.startingAreaHa.trim() !== '';

  return (
    <section className="block-area-details-card" aria-labelledby="block-area-details-heading">
      <BlockAreaDetailsHeader />
      {!primaryRow ? (
        <p className="block-area-details-card__empty">No block area rows yet.</p>
      ) : (
        <>
          <Grid className="block-area-details-card__starting-area-grid" withRowGap>
            <Column max={3} xlg={4} lg={5} md={4} sm={4}>
              <ReadonlyInput
                id={`block-area-details-${primaryRow.id}-starting-area`}
                label="Starting area from FTA (ha)"
              >
                {primaryRow.startingAreaHa || undefined}
              </ReadonlyInput>
              {showPrefillTag ? (
                <div className="block-area-details-card__prefill">
                  <Tooltip description={FTA_PREFILL_DESCRIPTION}>
                    <Tag type="blue" size="sm" tabIndex={0}>
                      FTA prefill
                    </Tag>
                  </Tooltip>
                </div>
              ) : null}
            </Column>
          </Grid>

          {initialRows.map((row, index) => {
            const otherWarnings = [
              ...new Set(row.warnings.filter((warning) => warning !== FTA_NO_DATA_WARNING)),
            ];

            return (
              <div key={row.id} className="block-area-details-card__mark-row">
                <Grid className="block-area-details-card__fields-grid" withRowGap>
                  <Column max={2} xlg={2} lg={4} md={4} sm={4}>
                    <ReadonlyInput
                      id={`block-area-details-${row.id}-mark`}
                      label={index === 0 ? 'Primary mark' : 'Secondary mark'}
                    >
                      {row.markLabel ?? undefined}
                    </ReadonlyInput>
                  </Column>
                  <Column max={2} xlg={2} lg={4} md={4} sm={4}>
                    <ReadonlyInput
                      id={`block-area-details-${row.id}-road-permit-mark`}
                      label="Road permit mark"
                    >
                      {row.roadPermitMark || undefined}
                    </ReadonlyInput>
                  </Column>
                  {AREA_FIELDS.map((areaField) => (
                    <Column key={areaField.key} max={3} xlg={3} lg={4} md={4} sm={4}>
                      <ReadonlyInput
                        id={`block-area-details-${row.id}-${areaField.key}`}
                        label={areaField.label}
                      >
                        {row[areaField.key] || undefined}
                      </ReadonlyInput>
                    </Column>
                  ))}
                </Grid>

                {row.warnings.includes(FTA_NO_DATA_WARNING) ? (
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
              </div>
            );
          })}
        </>
      )}
    </section>
  );
};

export default BlockAreaDetailsReadOnly;
