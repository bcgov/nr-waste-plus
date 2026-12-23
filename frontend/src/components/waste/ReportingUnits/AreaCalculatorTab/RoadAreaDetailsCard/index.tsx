import { Column, Grid, TextInput } from '@carbon/react';
import { type FC } from 'react';

import ReadonlyInput from '@/components/Form/ReadonlyInput';

import RoadSectionsTable from '../RoadSectionsTable';

import './index.scss';

import type { RoadSelectOption } from '../RoadSectionsTable';
import type { AreaCalculatorModel, RoadSectionRow, RoadWidths } from '../types';

/** One road width field and its captured design label. */
type RoadWidthField = {
  readonly key: keyof RoadWidths;
  readonly label: string;
};

/**
 * Road width fields in captured design order (issue #1624).
 *
 * D-022: the widths render both ways - editable inputs in form mode and
 * summary values in read-only mode. Values stay numeric text; `''` means not
 * entered and is never coerced to `0`.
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
  /** Road section rows owned by the Area calculator tab. */
  readonly sections: readonly RoadSectionRow[];
  /** Road width values shown above the table. */
  readonly widths: RoadWidths;
  /** Whether the card renders editable controls or read-only values. */
  readonly mode: AreaCalculatorModel['mode'];
  /** Cutting authority (block mark) options for the table. */
  readonly cuttingAuthorityOptions: readonly RoadSelectOption[];
  /** Receives the complete next sections array after any table edit. */
  readonly onSectionsChange: (sections: RoadSectionRow[]) => void;
  /** Receives the complete next widths object after any width edit. */
  readonly onWidthsChange: (widths: RoadWidths) => void;
}

/**
 * Road area details card (issue #1624).
 *
 * Renders the three road width fields and the Road lengths and areas table.
 * Layout follows the first-tab card pattern: a `detail-header-grid` heading and
 * Carbon `Grid`/`Column` responsive spans, so no card-local column template or
 * fixed design width is needed. Form mode makes the widths editable inputs;
 * read-only mode renders them as summaries through `ReadonlyInput` (D-022) and
 * the table drops every editable control and row action. Width values stay
 * numeric text - `''` is "not entered" and `0` is a value.
 */
const RoadAreaDetailsCard: FC<RoadAreaDetailsCardProps> = ({
  sections,
  widths,
  mode,
  cuttingAuthorityOptions,
  onSectionsChange,
  onWidthsChange,
}) => {
  const isReadOnly = mode === 'read-only';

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
        {ROAD_WIDTH_FIELDS.map(({ key, label }) => {
          const id = `road-width-${key}`;

          return (
            <Column key={key} max={3} xlg={4} lg={5} md={4} sm={4}>
              {isReadOnly ? (
                <ReadonlyInput id={id} label={label}>
                  {widths[key] || undefined}
                </ReadonlyInput>
              ) : (
                <TextInput
                  id={id}
                  labelText={label}
                  value={widths[key]}
                  inputMode="decimal"
                  onChange={(event) => onWidthsChange({ ...widths, [key]: event.target.value })}
                />
              )}
            </Column>
          );
        })}
      </Grid>
      <RoadSectionsTable
        rows={sections}
        mode={mode}
        cuttingAuthorityOptions={cuttingAuthorityOptions}
        onChange={onSectionsChange}
      />
    </section>
  );
};

export default RoadAreaDetailsCard;
