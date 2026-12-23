import type { AreaCalculatorModel, BlockAreaRow } from '../types';

/**
 * Editable form-state shape owned by the form twin.
 *
 * Row values stay numeric text; `''` means "not entered" and `0` is a value.
 */
export type BlockAreaFormValues = {
  rows: BlockAreaRow[];
};

/** Props for the editable form twin. */
export interface BlockAreaDetailsFormProps {
  /** Seed rows from the view model; captured when the card mounts. */
  readonly initialRows: readonly BlockAreaRow[];
  /** Receives the complete next rows array after every edit. */
  readonly onChange: (rows: BlockAreaRow[]) => void;
}

/** Props for the read-only summary twin. */
export interface BlockAreaDetailsReadOnlyProps {
  /** Rows rendered as read-only values. */
  readonly initialRows: readonly BlockAreaRow[];
}

/** Card props: the mode seam selecting the twins. */
export interface BlockAreaDetailsCardProps extends BlockAreaDetailsFormProps {
  /** Whether the card renders editable controls or read-only values. */
  readonly mode: AreaCalculatorModel['mode'];
}

/**
 * Seeds the form values from view-model rows.
 *
 * Optional and payload-null values normalize to `''` so every editable field
 * holds defined text ("not entered"), never a coerced `0`.
 *
 * @param rows - Seed rows from the Area calculator view model.
 * @returns The form twin's initial values.
 */
export const toFormValues = (rows: readonly BlockAreaRow[]): BlockAreaFormValues => ({
  rows: rows.map((row) => ({
    ...row,
    netWasteAreaHa: row.netWasteAreaHa ?? '',
    roadPermitMark: row.roadPermitMark ?? '',
    startingAreaType: row.startingAreaType ?? '',
    totalReserveAndRetentionAreaHa: row.totalReserveAndRetentionAreaHa ?? '',
    totalNpAreaHa: row.totalNpAreaHa ?? '',
    additionalAreasWithWastePresentHa: row.additionalAreasWithWastePresentHa ?? '',
  })),
});
