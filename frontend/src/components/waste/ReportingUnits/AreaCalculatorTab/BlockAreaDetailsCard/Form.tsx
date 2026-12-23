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
  AREA_FIELDS,
  FTA_NO_DATA_MESSAGE,
  FTA_NO_DATA_WARNING,
  FTA_PREFILL_DESCRIPTION,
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
 * truncated. `Starting area from FTA (ha)` is block-level and bound to the
 * primary row (index 0) until the contract exposes a block-level starting area
 * (OQ-008); editing a prefilled value flips its provenance to `MANUAL` (D-026).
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

  const primaryRowId = initialRows[0].id;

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

        <Grid className="block-area-details-card__starting-area-grid" withRowGap>
          <Column max={3} xlg={4} lg={5} md={4} sm={4}>
            <form.Field name="rows[0].startingAreaHa">
              {(field) => {
                const value = field.state.value;
                const invalidText = getAreaInvalidText(value);

                return (
                  <>
                    <TextInput
                      id={`block-area-details-${primaryRowId}-starting-area`}
                      labelText="Starting area from FTA (ha)"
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
                    <form.Subscribe selector={(state) => state.values.rows[0]}>
                      {(primaryRow) =>
                        primaryRow.source === 'FTA_PREFILL' &&
                        primaryRow.startingAreaHa.trim() !== '' ? (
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
                  </>
                );
              }}
            </form.Field>
          </Column>
          <Column max={3} xlg={4} lg={5} md={4} sm={4}>
            <form.Field name="rows[0].startingAreaType">
              {(field) => (
                <Select
                  id={`block-area-details-${primaryRowId}-starting-area-type`}
                  labelText="Starting area basis"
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
                  <form.Field name={`rows[${index}].roadPermitMark`}>
                    {(field) => (
                      <TextInput
                        id={`block-area-details-${row.id}-road-permit-mark`}
                        labelText="Road permit mark"
                        value={field.state.value ?? ''}
                        onChange={(event) => {
                          field.handleChange(event.target.value);
                          emit();
                        }}
                      />
                    )}
                  </form.Field>
                </Column>
                {AREA_FIELDS.map((areaField) => (
                  <Column key={areaField.key} max={3} xlg={3} lg={4} md={4} sm={4}>
                    <form.Field name={`rows[${index}].${areaField.key}`}>
                      {(field) => {
                        const value = field.state.value ?? '';
                        const invalidText = getAreaInvalidText(value);

                        return (
                          <TextInput
                            id={`block-area-details-${row.id}-${areaField.key}`}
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
      </form>
    </section>
  );
};

export default BlockAreaDetailsForm;
