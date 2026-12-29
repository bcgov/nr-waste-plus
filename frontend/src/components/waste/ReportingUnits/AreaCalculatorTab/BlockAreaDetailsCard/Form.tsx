import {
  Column,
  Grid,
  InlineNotification,
  Select,
  SelectItem,
  Tag,
  TextInput,
  Tooltip,
} from '@carbon/react';
import { useForm } from '@tanstack/react-form';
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
import { toFormValues } from './types';
import { getAreaInvalidText, toStartingAreaType } from './utils';

import type { BlockAreaDetailsFormProps } from './types';

/**
 * Editable Block-area details view with `@tanstack/react-form` state, mirroring
 * the first-tab submission-details card.
 *
 * The form owns row values seeded from `initialRows`; every edit reports the
 * complete next rows array through `onChange` so the tab keeps recomputing the
 * advisory total (D-016). Invalid values are kept and flagged, never clamped or
 * truncated. Editing a prefilled value flips its provenance to `MANUAL` (D-026).
 *
 * Layout follows Figma node `161:26449` as three fixed rows rather than one row
 * per timber mark:
 *
 * 1. `161:26450` read-only primary mark beside the `Starting area from FTA (ha)`
 *    combo box, whose Net/Gross basis is the field's unlabelled left half.
 * 2. `174:35620` road permit timber mark and its net waste area, both read-only.
 *    Rendered only when some row carries a road permit mark, so the absent
 *    contract field shows as no row rather than a row of placeholders.
 * 3. `161:26463` the three block-level area fields, the card's only free inputs.
 *
 * Block-level values bind to row index 0 because the contract carries no
 * block-level fields yet (OQ-008). Secondary marks are deliberately not rendered
 * here - the frame has no row for them, and they remain listed on the first
 * tab's waste assessment summary. They stay in `rows` so the road table's cutting
 * authority options and the advisory total keep working.
 */
export const BlockAreaDetailsForm: FC<BlockAreaDetailsFormProps> = ({ initialRows, onChange }) => {
  const form = useForm({ defaultValues: toFormValues(initialRows) });

  if (initialRows.length === 0) {
    return (
      <section className="block-area-details-card" aria-labelledby="block-area-details-heading">
        <BlockAreaDetailsHeader />
        <p className="block-area-details-card__empty">No block area rows yet.</p>
      </section>
    );
  }

  const primaryRow = initialRows[0];
  const primaryRowId = primaryRow.id;

  // The road permit row exists only once a mark carries one; the contract has no
  // road-permit linkage yet, so this stays hidden rather than showing blanks.
  const roadPermitRow = initialRows.find((row) => row.roadPermitMark?.trim());

  // Rows no longer render individually, so their warnings are collected once.
  const hasFtaNoData = initialRows.some((row) => row.warnings.includes(FTA_NO_DATA_WARNING));
  const otherWarnings = [
    ...new Set(
      initialRows.flatMap((row) =>
        row.warnings.filter((warning) => warning !== FTA_NO_DATA_WARNING),
      ),
    ),
  ];

  // Push the complete next rows array up after any field change.
  const emit = (): void => {
    onChange(form.state.values.rows.map((row) => ({ ...row })));
  };

  return (
    <section className="block-area-details-card" aria-labelledby="block-area-details-heading">
      <form
        className="block-area-details-card__form"
        aria-label="Block area details"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <BlockAreaDetailsHeader />

        <Grid className="block-area-details-card__summary-grid" withRowGap>
          <Column max={2} xlg={2} lg={3} md={3} sm={4}>
            <ReadonlyInput
              id={`block-area-details-${primaryRowId}-mark`}
              label={PRIMARY_MARK_LABEL}
            >
              {primaryRow.markLabel ?? undefined}
            </ReadonlyInput>
          </Column>
          <Column max={4} xlg={4} lg={5} md={5} sm={4}>
            <div className="block-area-details-card__combo">
              <label
                className="block-area-details-card__combo-label"
                id={`block-area-details-${primaryRowId}-starting-area-label`}
                htmlFor={`block-area-details-${primaryRowId}-starting-area`}
              >
                {STARTING_AREA_LABEL}
              </label>
              <div className="block-area-details-card__combo-row">
                <form.Field name="rows[0].startingAreaType">
                  {(field) => (
                    <Select
                      className="block-area-details-card__combo-basis"
                      id={`block-area-details-${primaryRowId}-starting-area-type`}
                      labelText={STARTING_AREA_BASIS_LABEL}
                      hideLabel
                      value={field.state.value ?? ''}
                      onChange={(event) => {
                        field.handleChange(toStartingAreaType(event.target.value));
                        emit();
                      }}
                    >
                      <SelectItem value="NET" text="Net" />
                      <SelectItem value="GROSS" text="Gross" />
                    </Select>
                  )}
                </form.Field>
                <form.Field name="rows[0].startingAreaHa">
                  {(field) => {
                    const value = field.state.value;
                    const invalidText = getAreaInvalidText(value);

                    return (
                      <TextInput
                        className="block-area-details-card__combo-value"
                        id={`block-area-details-${primaryRowId}-starting-area`}
                        // The group label names the field, so Carbon's own label is
                        // emptied and hidden rather than repeating it.
                        labelText=""
                        hideLabel
                        aria-labelledby={`block-area-details-${primaryRowId}-starting-area-label`}
                        value={value}
                        inputMode="decimal"
                        invalid={invalidText !== undefined}
                        invalidText={invalidText}
                        onChange={(event) => {
                          field.handleChange(event.target.value);
                          // Editing the prefilled value makes it manual.
                          if (form.getFieldValue('rows[0].source') === 'FTA_PREFILL') {
                            form.setFieldValue('rows[0].source', 'MANUAL');
                          }
                          emit();
                        }}
                      />
                    );
                  }}
                </form.Field>
              </div>
              <form.Subscribe selector={(state) => state.values.rows[0]}>
                {(subscribedRow) =>
                  subscribedRow.source === 'FTA_PREFILL' &&
                  subscribedRow.startingAreaHa.trim() !== '' ? (
                    <div className="block-area-details-card__prefill">
                      <Tooltip description={FTA_PREFILL_DESCRIPTION}>
                        <Tag type="blue" size="sm" tabIndex={0}>
                          FTA prefill
                        </Tag>
                      </Tooltip>
                    </div>
                  ) : null
                }
              </form.Subscribe>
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
              <form.Field name={`rows[0].${areaField.key}`}>
                {(field) => {
                  const value = field.state.value ?? '';
                  const invalidText = getAreaInvalidText(value);

                  return (
                    <TextInput
                      id={`block-area-details-${primaryRowId}-${areaField.key}`}
                      labelText={areaField.label}
                      value={value}
                      inputMode="decimal"
                      invalid={invalidText !== undefined}
                      invalidText={invalidText}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                        emit();
                      }}
                    />
                  );
                }}
              </form.Field>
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
      </form>
    </section>
  );
};

export default BlockAreaDetailsForm;
