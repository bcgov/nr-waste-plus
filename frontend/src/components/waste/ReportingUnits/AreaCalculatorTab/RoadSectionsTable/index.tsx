import { useMemo, useState, type FC } from 'react';

import TableResource from '@/components/Form/TableResource';

import type { RoadSectionRow } from '../types';
import type { TableHeaderType } from '@/types/tableResource.types';

/** One selectable option for a road section column. */
export type RoadSelectOption = {
  /** Value stored on the row. */
  readonly value: string;
  /** Visible option text. */
  readonly label: string;
};

/**
 * A road section row prepared for display.
 *
 * `totalSectionLengthM` is derived from the two stations rather than stored on
 * the row, so an edit to either station can never leave a stale length behind.
 */
type RoadSectionDisplayRow = RoadSectionRow & {
  totalSectionLengthM: string;
};

/**
 * Column-to-persistence map (#1624, OQ-015).
 *
 * The only documented persisted fields in `BlockAreaSegmentEntity` /
 * `BlockAreaSegmentDto` are `blockMarkId` (cutting authority) and `roadLengthM`
 * (total section length, derived here from the stations). No documented
 * persisted field exists for the other six columns - road name, accounted-for,
 * section start, section end, one-sided/two-sided and road surface status - so
 * those are local-only and must never be sent to the server or presented as
 * saved.
 */

/** Default page size for the road sections table. */
const DEFAULT_PAGE_SIZE = 10;

/** Table heading, rendered above the table as the design's data table header. */
const TABLE_TITLE = 'Road lengths and areas';

/**
 * Table helper copy (Figma node `161:25122`). The frame still tells the user to
 * "click ‘add’" even though this pass renders no add control: the design places
 * add as a per-row `Add--alt` action (node `161:25195`), which returns with the
 * editable cell.
 */
const TABLE_DESCRIPTION =
  'Enter details for each section of the roads associated with this Waste assessment area and click ‘add’';

/** Non-negative decimal station text: no sign, no exponent. */
const STATION_VALUE_PATTERN = /^\d+(?:\.\d+)?$/;

/**
 * Checks whether station text is a valid non-negative decimal number.
 *
 * @param value - Station text exactly as stored.
 * @returns True when the trimmed text is a non-negative decimal number.
 */
const isStationValue = (value: string): boolean => STATION_VALUE_PATTERN.test(value.trim());

/**
 * Converts station text to a number without changing the stored text.
 *
 * @param value - Station text exactly as stored.
 * @returns The number, or `undefined` when the text is not a valid station.
 */
const toStationNumber = (value: string): number | undefined =>
  isStationValue(value) ? Number(value.trim()) : undefined;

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
 * valid numbers and end > start. Otherwise `-`; the stored stations are never
 * clamped or rewritten.
 *
 * @param startM - Start station text.
 * @param endM - End station text.
 * @returns The rounded length as text, or `-` when it cannot be derived.
 */
export const getSectionLengthText = (startM: string, endM: string): string => {
  const start = toStationNumber(startM);
  const end = toStationNumber(endM);

  if (start === undefined || end === undefined || end <= start) {
    return '-';
  }

  return String(roundToThreeDecimals(end - start));
};

/** Renders an unentered value as the design's dash instead of an empty cell. */
const toDisplayText = (value: string): string => (value.trim() === '' ? '-' : value);

/** Props for the Road lengths and areas table. */
export interface RoadSectionsTableProps {
  /** Road section rows owned by the Area calculator tab. */
  readonly rows: readonly RoadSectionRow[];
  /** Cutting authority (block mark) options for the authority column. */
  readonly cuttingAuthorityOptions: readonly RoadSelectOption[];
}

/**
 * Road lengths and areas table (issue #1624).
 *
 * Display-only for now and rendered through the shared {@link TableResource}:
 * the frame's data table carries no width column and road marks are added on
 * the first tab, so this pass has no inputs, no row actions and no add control.
 * An editable cell is planned and will restore the write path.
 *
 * Paging is local - the tab owns the rows in memory - so the current page is
 * sliced here and the page metadata is synthesized to match that slice. The
 * total section length is derived from the stations and never mutates them.
 */
const RoadSectionsTable: FC<RoadSectionsTableProps> = ({ rows, cuttingAuthorityOptions }) => {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const displayRows = useMemo<RoadSectionDisplayRow[]>(
    () =>
      rows.map((row) => ({
        ...row,
        totalSectionLengthM: getSectionLengthText(row.sectionStartM, row.sectionEndM),
      })),
    [rows],
  );

  const headers = useMemo<TableHeaderType<RoadSectionDisplayRow>[]>(
    // `TableResource` renders only headers flagged `selected`, and
    // `useTableToolbar` never selects a column that did not arrive selected.
    () => [
      {
        key: 'roadName',
        header: 'Road name for section of road assessed',
        selected: true,
        renderAs: toDisplayText,
      },
      {
        key: 'accountedForInStartingArea',
        header: 'Is it accounted for in starting area?',
        selected: true,
        renderAs: toDisplayText,
      },
      {
        // Options come from the block's marks. An unknown or absent value still
        // shows the raw value rather than blanking the cell.
        key: 'cuttingAuthorityMarkSequenceNo',
        header: 'Cutting authority is it located in',
        selected: true,
        renderAs: (value: string) =>
          toDisplayText(
            cuttingAuthorityOptions.find(({ value: option }) => option === value)?.label ?? value,
          ),
      },
      {
        key: 'sectionStartM',
        header: 'Section starts from road station (m)',
        selected: true,
        renderAs: toDisplayText,
      },
      {
        key: 'sectionEndM',
        header: 'Section ends at road station (m)',
        selected: true,
        renderAs: toDisplayText,
      },
      {
        key: 'totalSectionLengthM',
        header: 'Total section length (m)',
        selected: true,
        renderAs: (value: string) => <span className="road-sections-table__length">{value}</span>,
      },
      {
        key: 'oneSidedOrTwoSided',
        header: 'One-sided or two-sided?',
        selected: true,
        renderAs: toDisplayText,
      },
      {
        key: 'roadSurfaceStatus',
        header: 'Road surface status',
        selected: true,
        renderAs: toDisplayText,
      },
    ],
    [cuttingAuthorityOptions],
  );

  const totalPages = Math.ceil(displayRows.length / pageSize) || 1;
  // Rows can shrink while a later page is open, so clamp rather than render empty.
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = displayRows.slice(safePage * pageSize, safePage * pageSize + pageSize);

  return (
    <div className="road-sections-table">
      <div className="road-sections-table__header">
        <h3 className="road-sections-table__title">{TABLE_TITLE}</h3>
        <p className="road-sections-table__description">{TABLE_DESCRIPTION}</p>
      </div>
      <TableResource<RoadSectionDisplayRow>
        id="road-sections-table"
        headers={headers}
        content={{
          content: pageRows,
          page: {
            size: pageSize,
            number: safePage,
            totalElements: displayRows.length,
            totalPages,
          },
        }}
        loading={false}
        error={false}
        displayToolbar={false}
        displayRange
        onPageChange={({ page: nextPage, pageSize: nextPageSize }) => {
          setPage(nextPage);
          setPageSize(nextPageSize);
        }}
      />
    </div>
  );
};

export default RoadSectionsTable;
