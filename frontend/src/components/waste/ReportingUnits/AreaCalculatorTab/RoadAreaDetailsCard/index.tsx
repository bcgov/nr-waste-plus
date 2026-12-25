import { Column, Grid } from '@carbon/react';
import { type FC } from 'react';

import ReadonlyInput from '@/components/Form/ReadonlyInput';

import RoadSectionsTable from '../RoadSectionsTable';

import './index.scss';

import type { RoadSelectOption } from '../RoadSectionsTable';
import type { RoadSectionRow, RoadWidths } from '../types';

/** One road width field and its captured design label. */
type RoadWidthField = {
  readonly key: keyof RoadWidths;
  readonly label: string;
};

/**
 * Road width fields in captured design order (issue #1624).
 *
 * D-022 revised 2026-12-23: Figma node `161:25109` shows all three as populated
 * display values, and the table beneath them (`161:25140`) has no width column,
 * so the card never accepts width input. They render read-only in both modes and
 * arrive with the block payload. Values stay numeric text; `''` means not entered
 * and is never coerced to `0`.
 */
const ROAD_WIDTH_FIELDS: readonly RoadWidthField[] = [
  { key: 'averageBuiltRoadSurfaceWidthM', label: 'Average built road surface width (m)' },
  { key: 'totalExternalRoadRowWidthM', label: 'Total external road RoW width (m)' },
  {
    key: 'totalInternalRoadPermitRowWidthM',
    label: 'Total internal road permit or other timbermark RoW width (m)',
  },
];

/** Props for the Road area details card. */
export interface RoadAreaDetailsCardProps {
  /** Road section rows supplied by the Area calculator tab. */
  readonly sections: readonly RoadSectionRow[];
  /** Road width values shown above the table. */
  readonly widths: RoadWidths;
  /** Cutting authority (block mark) options for the table. */
  readonly cuttingAuthorityOptions: readonly RoadSelectOption[];
}

/**
 * Road area details card (issue #1624).
 *
 * Renders the three road width fields and the Road lengths and areas table.
 * Layout follows the first-tab card pattern: a `detail-header-grid` heading and
 * Carbon `Grid`/`Column` responsive spans, so no card-local column template or
 * fixed design width is needed.
 *
 * The whole card is read-only in this pass. The widths are display values
 * (D-022 revised): the frame gives the table no width column, so nothing here
 * can derive them and they arrive with the block payload. The table renders
 * through `TableResource` with no inputs, row actions or add control, because
 * road marks are added on the first tab; the editable cell is still to come.
 * Width values stay numeric text - `''` is "not entered" and `0` is a value.
 */
const RoadAreaDetailsCard: FC<RoadAreaDetailsCardProps> = ({
  sections,
  widths,
  cuttingAuthorityOptions,
}) => {
  return (
    <section className="road-area-details-card" aria-labelledby="road-area-details-heading">
      <Grid className="detail-header-grid road-area-details-card__header-grid">
        <Column lg={12} md={8} sm={4} className="road-area-details-card__title-column">
          <h2 id="road-area-details-heading" className="road-area-details-card__title">
            Road area details
          </h2>
          <p className="road-area-details-card__helper">
            Use the Road Lengths and Areas table to enter average road surface widths and section
            lengths
          </p>
        </Column>
      </Grid>
      <Grid className="road-area-details-card__widths-grid" withRowGap>
        {ROAD_WIDTH_FIELDS.map(({ key, label }) => (
          <Column key={key} max={3} xlg={4} lg={5} md={4} sm={4}>
            <ReadonlyInput id={`road-width-${key}`} label={label}>
              {widths[key] || undefined}
            </ReadonlyInput>
          </Column>
        ))}
      </Grid>
      <RoadSectionsTable rows={sections} cuttingAuthorityOptions={cuttingAuthorityOptions} />
    </section>
  );
};

export default RoadAreaDetailsCard;
