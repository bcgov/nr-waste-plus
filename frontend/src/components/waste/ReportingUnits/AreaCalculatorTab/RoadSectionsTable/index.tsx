import { Add, Copy, Edit, TrashCan } from '@carbon/icons-react';
import {
  Button,
  IconButton,
  Pagination,
  Select,
  SelectItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TextInput,
} from '@carbon/react';
import { useEffect, useRef, useState, type FC, type ReactElement } from 'react';

import type { AreaCalculatorModel, RoadSectionRow } from '../types';

/** One selectable option for a road section select cell. */
export type RoadSelectOption = {
  /** Value stored on the row. */
  readonly value: string;
  /** Visible option text. */
  readonly label: string;
};

/**
 * Editable road section fields rendered as controls in form mode.
 *
 * Persistence map (#1624, OQ-015). The only documented persisted fields in
 * `BlockAreaSegmentEntity`/`BlockAreaSegmentDto` are `blockMarkId` (cutting
 * authority) and `roadLengthM` (total section length, derived here from the
 * stations). No documented persisted field exists for the other six data
 * columns - road name, accounted-for, section start, section end,
 * one-sided/two-sided and road surface status - nor for the row actions:
 * those are local-only and must never be sent to the server or presented as
 * saved.
 */
type RoadSectionFieldKey =
  | 'roadName'
  | 'accountedForInStartingArea'
  | 'cuttingAuthorityMarkSequenceNo'
  | 'sectionStartM'
  | 'sectionEndM'
  | 'oneSidedOrTwoSided'
  | 'roadSurfaceStatus';

/** Road section fields backed by a select control. */
type RoadSectionSelectFieldKey = Exclude<
  RoadSectionFieldKey,
  'roadName' | 'sectionStartM' | 'sectionEndM'
>;

/** Default page size for the road sections table. */
const DEFAULT_PAGE_SIZE = 10;

/** Selectable page sizes for the road sections table. */
const PAGE_SIZES: readonly number[] = [10, 20, 30];

/** Table title, also used as the table's accessible caption. */
const TABLE_TITLE = 'Road lengths and areas';

/**
 * Table helper copy (Figma 150:43869, D-028). `‘+’` is descriptive; the actual
 * control is the labelled Add button below.
 */
const TABLE_DESCRIPTION =
  'Enter details for each section of the roads associated with this Waste assessment area and click ‘+’ to add.';

/** Placeholder text shown by a select cell until an option is chosen. */
const CHOOSE_AN_OPTION = 'Choose an option';

/** Captured option domain for the accounted-for column (2026-12-21). */
const ACCOUNTED_FOR_OPTIONS: readonly RoadSelectOption[] = [
  { value: 'Yes', label: 'Yes' },
  { value: 'No', label: 'No' },
];

/** Captured option domain for the one-sided/two-sided column (2026-12-21). */
const SIDED_OPTIONS: readonly RoadSelectOption[] = [
  { value: 'One-sided', label: 'One-sided' },
  { value: 'Two-sided', label: 'Two-sided' },
];

/** Captured option domain for the road surface status column (2026-12-21). */
const SURFACE_STATUS_OPTIONS: readonly RoadSelectOption[] = [
  { value: 'Present', label: 'Present' },
  { value: 'Debuilt', label: 'Debuilt' },
  { value: 'Not built', label: 'Not built' },
];

/**
 * The nine captured columns in design order. Every column renders in both
 * modes; the Actions column holds no control in read-only mode.
 */
const COLUMN_HEADERS = [
  'Road name for section of road assessed',
  'Is it accounted for in starting area?',
  'Cutting authority is it located in',
  'Section starts from road station (m)',
  'Section ends at road station (m)',
  'Total section length (m)',
  'One-sided or two-sided?',
  'Road surface status',
  'Actions',
] as const;

/** Message shown for a required field left blank after blur. */
const REQUIRED_MESSAGE = 'This field is required.';

/** Message shown for station text that is not a number. */
const NUMBER_MESSAGE = 'Enter a number.';

/** Message shown on the end station when it is not after the start station. */
const END_BEFORE_START_MESSAGE = 'End station must be greater than start station.';

/** Note shown under the cutting authority control when no marks are available. */
const CUTTING_AUTHORITY_EMPTY_NOTE = 'Options to be provided';

/** Non-negative decimal station text: no sign, no exponent. */
const STATION_VALUE_PATTERN = /^\d+(?:\.\d+)?$/;

/**
 * Checks whether station text is a valid non-negative decimal number.
 *
 * @param value - Station text exactly as typed.
 * @returns True when the trimmed text is a non-negative decimal number.
 */
const isStationValue = (value: string): boolean => STATION_VALUE_PATTERN.test(value.trim());

/**
 * Converts station text to a number without changing the stored text.
 *
 * @param value - Station text exactly as typed.
 * @returns The number, or `undefined` when the text is not a valid station.
 */
const toStationNumber = (value: string): number | undefined => {
  const trimmed = value.trim();
  return STATION_VALUE_PATTERN.test(trimmed) ? Number(trimmed) : undefined;
};

/**
 * Rounds a length to three decimals for display.
 *
 * @param value - Raw length in metres.
 * @returns The length rounded to three decimals.
 */
const roundToThreeDecimals = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Derives the displayed total section length.
 *
 * End minus start, rounded to three decimals, only when both stations are
 * valid numbers and end > start. Otherwise `-`; the entered stations are
 * never clamped or rewritten.
 *
 * @param startM - Start station text.
 * @param endM - End station text.
 * @returns The rounded length as text, or `-` when it cannot be derived.
 */
const getSectionLengthText = (startM: string, endM: string): string => {
  const start = toStationNumber(startM);
  const end = toStationNumber(endM);

  if (start === undefined || end === undefined || end <= start) {
    return '-';
  }

  return String(roundToThreeDecimals(end - start));
};

/** Props for the Road lengths and areas table. */
export interface RoadSectionsTableProps {
  /** Road section rows owned by the Area calculator tab. */
  readonly rows: readonly RoadSectionRow[];
  /** Whether the table renders editable controls or read-only values. */
  readonly mode: AreaCalculatorModel['mode'];
  /** Cutting authority (block mark) options for the select column. */
  readonly cuttingAuthorityOptions: readonly RoadSelectOption[];
  /** Receives the complete next rows array after any edit. */
  readonly onChange: (rows: RoadSectionRow[]) => void;
}

/**
 * Road lengths and areas table (issue #1624).
 *
 * Paginated, editable-in-place table of road sections with add, edit,
 * replicate and delete row actions on local state. The total section length
 * is derived from the stations (end minus start) and never mutates them.
 * Read-only mode renders values only: no inputs, no row actions and no add
 * control. Cutting authority options come from the block's marks; when none
 * are available the control is disabled with the exact note
 * `Options to be provided`.
 */
const RoadSectionsTable: FC<RoadSectionsTableProps> = ({
  rows,
  mode,
  cuttingAuthorityOptions,
  onChange,
}) => {
  const isReadOnly = mode === 'read-only';
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  // Required/number errors stay hidden until the field is blurred at least
  // once; a freshly added blank row never shows an error.
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const rowIdCounter = useRef(0);
  const firstInputRefs = useRef(new Map<string, HTMLInputElement>());
  const pendingFocusRowId = useRef<string | null>(null);

  const pageRows = rows.slice((page - 1) * pageSize, page * pageSize);
  const hasCuttingAuthorityOptions = cuttingAuthorityOptions.length > 0;

  // Focuses a row's first input once it has rendered (new rows land on a new
  // page). Runs after every render without state updates: the pending id is
  // ref-held, so focusing never schedules another render.
  useEffect(() => {
    const rowId = pendingFocusRowId.current;

    if (rowId === null) {
      return;
    }

    const input = firstInputRefs.current.get(rowId);

    if (!input) {
      return;
    }

    input.focus();
    pendingFocusRowId.current = null;
  });

  /**
   * Creates a fresh local row key.
   *
   * @returns A key unique within this mounted table.
   */
  const makeRowId = (): string => {
    rowIdCounter.current += 1;
    return `road-section-local-${rowIdCounter.current}`;
  };

  /**
   * Creates a blank road section row.
   *
   * @param id - Local row key.
   * @returns A row with every field empty.
   */
  const createBlankRow = (id: string): RoadSectionRow => ({
    id,
    roadName: '',
    accountedForInStartingArea: '',
    cuttingAuthorityMarkSequenceNo: '',
    sectionStartM: '',
    sectionEndM: '',
    oneSidedOrTwoSided: '',
    roadSurfaceStatus: '',
  });

  const markTouched = (rowId: string, field: RoadSectionFieldKey): void => {
    setTouched((previous) => {
      const key = `${rowId}:${field}`;

      if (previous.has(key)) {
        return previous;
      }

      const next = new Set(previous);
      next.add(key);
      return next;
    });
  };

  const patchRow = (rowId: string, patch: Partial<RoadSectionRow>): void => {
    onChange(rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)));
  };

  const updateField = (rowId: string, field: RoadSectionFieldKey, value: string): void => {
    patchRow(rowId, { [field]: value });
  };

  /**
   * Field errors for one row. Required and number-format errors appear only
   * after the field is blurred; the end-before-start error appears as soon as
   * both stations are valid numbers.
   *
   * @param row - Row to validate.
   * @returns Messages keyed by field.
   */
  const getFieldErrors = (row: RoadSectionRow): Partial<Record<RoadSectionFieldKey, string>> => {
    const errors: Partial<Record<RoadSectionFieldKey, string>> = {};
    const requiredFields: RoadSectionFieldKey[] = [
      'roadName',
      'accountedForInStartingArea',
      'sectionStartM',
      'sectionEndM',
      'oneSidedOrTwoSided',
      'roadSurfaceStatus',
      ...(hasCuttingAuthorityOptions ? (['cuttingAuthorityMarkSequenceNo'] as const) : []),
    ];

    for (const field of requiredFields) {
      if (row[field].trim() === '' && touched.has(`${row.id}:${field}`)) {
        errors[field] = REQUIRED_MESSAGE;
      }
    }

    for (const field of ['sectionStartM', 'sectionEndM'] as const) {
      const value = row[field].trim();

      if (value !== '' && !isStationValue(value) && touched.has(`${row.id}:${field}`)) {
        errors[field] = NUMBER_MESSAGE;
      }
    }

    const start = toStationNumber(row.sectionStartM);
    const end = toStationNumber(row.sectionEndM);

    if (start !== undefined && end !== undefined && end <= start) {
      errors.sectionEndM = END_BEFORE_START_MESSAGE;
    }

    return errors;
  };

  const handleAdd = (): void => {
    const row = createBlankRow(makeRowId());
    const nextRows = [...rows, row];

    onChange(nextRows);
    setPage(Math.max(1, Math.ceil(nextRows.length / pageSize)));
    pendingFocusRowId.current = row.id;
  };

  const handleEdit = (rowId: string): void => {
    firstInputRefs.current.get(rowId)?.focus();
  };

  const handleReplicate = (rowId: string): void => {
    const sourceIndex = rows.findIndex((row) => row.id === rowId);

    if (sourceIndex === -1) {
      return;
    }

    const source = rows[sourceIndex];
    const copy: RoadSectionRow = {
      ...createBlankRow(makeRowId()),
      // D-023 (#1624): replicate copies only the section length and width
      // fields. The captured row model carries no row-level width field, so
      // the length inputs (start/end stations) are the only fields copied.
      // Road name, accounted-for, cutting authority, sidedness and surface
      // status always start blank.
      sectionStartM: source.sectionStartM,
      sectionEndM: source.sectionEndM,
    };

    onChange([...rows.slice(0, sourceIndex + 1), copy, ...rows.slice(sourceIndex + 1)]);
  };

  const handleDelete = (rowId: string): void => {
    const nextRows = rows.filter((row) => row.id !== rowId);

    onChange(nextRows);
    // Deleting the last row of a page steps back one page.
    const maxPage = Math.max(1, Math.ceil(nextRows.length / pageSize));

    if (page > maxPage) {
      setPage(maxPage);
    }

    setTouched((previous) => {
      const next = new Set(previous);

      for (const key of next) {
        if (key.startsWith(`${rowId}:`)) {
          next.delete(key);
        }
      }

      return next;
    });
  };

  const getCuttingAuthorityLabel = (value: string): string => {
    if (value === '') {
      return '-';
    }

    return cuttingAuthorityOptions.find((option) => option.value === value)?.label ?? value;
  };

  const renderLengthCell = (row: RoadSectionRow): ReactElement => (
    <span className="road-sections-table__length">
      {getSectionLengthText(row.sectionStartM, row.sectionEndM)}
    </span>
  );

  const renderTextCell = (
    row: RoadSectionRow,
    field: Extract<RoadSectionFieldKey, 'sectionStartM' | 'sectionEndM'>,
    label: string,
    error: string | undefined,
  ): ReactElement => (
    <TextInput
      id={`road-section-${row.id}-${field}`}
      labelText={label}
      hideLabel
      value={row[field]}
      inputMode="decimal"
      invalid={error !== undefined}
      invalidText={error}
      onBlur={() => markTouched(row.id, field)}
      onChange={(event) => updateField(row.id, field, event.target.value)}
    />
  );

  const renderSelectCell = (
    row: RoadSectionRow,
    field: RoadSectionSelectFieldKey,
    label: string,
    options: readonly RoadSelectOption[],
    error: string | undefined,
    extra: { disabled?: boolean; helperText?: string } = {},
  ): ReactElement => (
    <Select
      id={`road-section-${row.id}-${field}`}
      labelText={label}
      hideLabel
      value={row[field]}
      disabled={extra.disabled}
      helperText={extra.helperText}
      invalid={error !== undefined}
      invalidText={error}
      onBlur={() => markTouched(row.id, field)}
      onChange={(event) => updateField(row.id, field, event.target.value)}
    >
      <SelectItem value="" text={CHOOSE_AN_OPTION} />
      {options.map((option) => (
        <SelectItem key={option.value} value={option.value} text={option.label} />
      ))}
    </Select>
  );

  const renderFormCells = (
    row: RoadSectionRow,
    errors: Partial<Record<RoadSectionFieldKey, string>>,
  ): ReactElement[] => {
    return [
      <TableCell key="accountedForInStartingArea">
        {renderSelectCell(
          row,
          'accountedForInStartingArea',
          COLUMN_HEADERS[1],
          ACCOUNTED_FOR_OPTIONS,
          errors.accountedForInStartingArea,
        )}
      </TableCell>,
      <TableCell key="cuttingAuthority" className="road-sections-table__cell--wide">
        {renderSelectCell(
          row,
          'cuttingAuthorityMarkSequenceNo',
          COLUMN_HEADERS[2],
          cuttingAuthorityOptions,
          errors.cuttingAuthorityMarkSequenceNo,
          {
            disabled: !hasCuttingAuthorityOptions,
            helperText: hasCuttingAuthorityOptions ? undefined : CUTTING_AUTHORITY_EMPTY_NOTE,
          },
        )}
      </TableCell>,
      <TableCell key="sectionStartM" className="road-sections-table__cell--wide">
        {renderTextCell(row, 'sectionStartM', COLUMN_HEADERS[3], errors.sectionStartM)}
      </TableCell>,
      <TableCell key="sectionEndM" className="road-sections-table__cell--wide">
        {renderTextCell(row, 'sectionEndM', COLUMN_HEADERS[4], errors.sectionEndM)}
      </TableCell>,
      <TableCell key="totalSectionLength">{renderLengthCell(row)}</TableCell>,
      <TableCell key="oneSidedOrTwoSided">
        {renderSelectCell(
          row,
          'oneSidedOrTwoSided',
          COLUMN_HEADERS[6],
          SIDED_OPTIONS,
          errors.oneSidedOrTwoSided,
        )}
      </TableCell>,
      <TableCell key="roadSurfaceStatus">
        {renderSelectCell(
          row,
          'roadSurfaceStatus',
          COLUMN_HEADERS[7],
          SURFACE_STATUS_OPTIONS,
          errors.roadSurfaceStatus,
        )}
      </TableCell>,
      <TableCell key="actions">
        <div className="road-sections-table__actions">
          <IconButton kind="ghost" size="sm" label="Edit" onClick={() => handleEdit(row.id)}>
            <Edit />
          </IconButton>
          <IconButton
            kind="ghost"
            size="sm"
            label="Replicate"
            onClick={() => handleReplicate(row.id)}
          >
            <Copy />
          </IconButton>
          <IconButton kind="ghost" size="sm" label="Delete" onClick={() => handleDelete(row.id)}>
            <TrashCan />
          </IconButton>
        </div>
      </TableCell>,
    ];
  };

  const renderReadOnlyCells = (row: RoadSectionRow): ReactElement[] => [
    <TableCell key="roadName">{row.roadName || '-'}</TableCell>,
    <TableCell key="accountedForInStartingArea">{row.accountedForInStartingArea || '-'}</TableCell>,
    <TableCell key="cuttingAuthority">
      {getCuttingAuthorityLabel(row.cuttingAuthorityMarkSequenceNo)}
    </TableCell>,
    <TableCell key="sectionStartM">{row.sectionStartM || '-'}</TableCell>,
    <TableCell key="sectionEndM">{row.sectionEndM || '-'}</TableCell>,
    <TableCell key="totalSectionLength">{renderLengthCell(row)}</TableCell>,
    <TableCell key="oneSidedOrTwoSided">{row.oneSidedOrTwoSided || '-'}</TableCell>,
    <TableCell key="roadSurfaceStatus">{row.roadSurfaceStatus || '-'}</TableCell>,
    <TableCell key="actions" />,
  ];

  return (
    <div className="road-sections-table">
      <TableContainer
        className="road-sections-table__container"
        title={TABLE_TITLE}
        description={TABLE_DESCRIPTION}
      >
        <Table className="road-sections-table__table" size="lg">
          <caption className="cds--visually-hidden">{TABLE_TITLE}</caption>
          <TableHead>
            <TableRow>
              {COLUMN_HEADERS.map((header) => (
                <TableHeader key={header}>{header}</TableHeader>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {pageRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMN_HEADERS.length}>
                  <p className="road-sections-table__empty">No road sections yet.</p>
                </TableCell>
              </TableRow>
            ) : (
              pageRows.map((row) => {
                const errors = getFieldErrors(row);

                return (
                  <TableRow key={row.id}>
                    {isReadOnly ? (
                      renderReadOnlyCells(row)
                    ) : (
                      <>
                        <TableCell key="roadName" className="road-sections-table__cell--wide">
                          <TextInput
                            id={`road-section-${row.id}-roadName`}
                            labelText={COLUMN_HEADERS[0]}
                            hideLabel
                            value={row.roadName}
                            invalid={errors.roadName !== undefined}
                            invalidText={errors.roadName}
                            onBlur={() => markTouched(row.id, 'roadName')}
                            onChange={(event) =>
                              updateField(row.id, 'roadName', event.target.value)
                            }
                            ref={(element: unknown) => {
                              if (element instanceof HTMLInputElement) {
                                firstInputRefs.current.set(row.id, element);
                              } else {
                                firstInputRefs.current.delete(row.id);
                              }
                            }}
                          />
                        </TableCell>
                        {renderFormCells(row, errors)}
                      </>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableContainer>
      {isReadOnly ? null : (
        <Button kind="ghost" renderIcon={Add} onClick={handleAdd}>
          Add
        </Button>
      )}
      <Pagination
        id="road-sections-pagination"
        className="road-sections-table__pagination"
        page={page}
        pageSize={pageSize}
        pageSizes={[...PAGE_SIZES]}
        pageSizeInputDisabled
        totalItems={rows.length}
        itemRangeText={(min, max, total) =>
          total === 0 ? '0 of 0 items' : `${min}–${max} of ${total} items`
        }
        onChange={({ page: nextPage, pageSize: nextPageSize }) => {
          setPage(nextPage);
          setPageSize(nextPageSize);
        }}
      />
    </div>
  );
};

export default RoadSectionsTable;
