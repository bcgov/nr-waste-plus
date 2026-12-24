import { Column, Grid, Tile } from '@carbon/react';
import { type FC } from 'react';

import DateTag from '@/components/core/Tags/DateTag';
import EmptyValueTag from '@/components/core/Tags/EmptyValueTag';
import ReadonlyInput from '@/components/Form/ReadonlyInput';
import { toTimberMarkStrings } from '@/components/waste/ReportingUnits/BlockDetailsTab/cards/SubmissionDetailsCard/shared/format';

import type { BlockDetailsDto, ReportingUnitDto } from '@/types/reportingUnit.types';

import './index.scss';

/** Block-details fields the summary strip can display when the block response provides them. */
type SummaryBlockDetails = Pick<
  BlockDetailsDto,
  'licenseNumber' | 'cuttingPermit' | 'timberMark' | 'secondaryTimberMarks' | 'updatedAt'
>;

type BlockDetailsSummaryProps = {
  /** Reporting unit data whose read-only fields are shown in the summary card. */
  readonly data: ReportingUnitDto;
  /** Optional block details supplying the row 2 identity, mark and update values. */
  readonly blockDetails?: SummaryBlockDetails;
};

/**
 * Read-only "Reporting unit summary" card for the block details page.
 *
 * Renders the twelve summary fields from Figma 273:33930 — row 1 client name,
 * client ID, district, grades, sampling option; row 2 licence No., cutting
 * permit, timber mark, secondary mark, survey date, FTA status, last updated —
 * as {@link ReadonlyInput} definition lists inside a bordered card. Row 1 values
 * come from the reporting unit; row 2 reads the available identity/update
 * fields from the block response and falls back to {@link EmptyValueTag}.
 * Secondary marks are listed in payload order, comma-separated. Survey date and
 * FTA status stay placeholders until the FTA contract seam lands (S11/#1251).
 * Values are display-only: no inputs, edit controls or links are rendered.
 *
 * @param props - Component props.
 * @param props.data - The reporting unit to summarise.
 * @param props.blockDetails - Optional block details for row 2 values.
 * @returns The summary card, ready to be placed inside a layout `Column`.
 */
const BlockDetailsSummary: FC<BlockDetailsSummaryProps> = ({ data, blockDetails }) => (
  <Tile className="rublock-summary" data-testid="block-details-summary">
    <h2 className="rublock-summary__title">Reporting unit summary</h2>
    <Grid className="rublock-summary__grid" data-testid="block-details-summary-fields">
      <Column max={4} xlg={4} lg={4} md={4} sm={4}>
        <ReadonlyInput label="Client name">
          <span>{data.client.description}</span>
        </ReadonlyInput>
      </Column>
      <Column max={2} xlg={2} lg={2} md={4} sm={4}>
        <ReadonlyInput label="Client ID">
          <span>{data.client.code}</span>
        </ReadonlyInput>
      </Column>
      <Column max={4} xlg={4} lg={4} md={4} sm={4}>
        <ReadonlyInput label="District">
          <span>
            {data.district.code} - {data.district.description}
          </span>
        </ReadonlyInput>
      </Column>
      <Column max={2} xlg={2} lg={2} md={4} sm={4}>
        <ReadonlyInput label="Grades">
          <EmptyValueTag value={data.grade.description || ''} />
        </ReadonlyInput>
      </Column>
      <Column max={4} xlg={4} lg={4} md={4} sm={4}>
        <ReadonlyInput label="Sampling option">
          <span>
            {data.sampling.code} - {data.sampling.description}
          </span>
        </ReadonlyInput>
      </Column>
      <Column max={2} xlg={2} lg={2} md={4} sm={4}>
        <ReadonlyInput label="Licence No.">
          <EmptyValueTag value={blockDetails?.licenseNumber} />
        </ReadonlyInput>
      </Column>
      <Column max={2} xlg={2} lg={2} md={4} sm={4}>
        <ReadonlyInput label="Cutting permit">
          <EmptyValueTag value={blockDetails?.cuttingPermit} />
        </ReadonlyInput>
      </Column>
      <Column max={2} xlg={2} lg={2} md={4} sm={4}>
        <ReadonlyInput label="Timber mark">
          <EmptyValueTag value={blockDetails?.timberMark} />
        </ReadonlyInput>
      </Column>
      <Column max={2} xlg={2} lg={2} md={4} sm={4}>
        <ReadonlyInput label="Secondary mark">
          <EmptyValueTag
            value={toTimberMarkStrings(blockDetails?.secondaryTimberMarks).join(', ')}
          />
        </ReadonlyInput>
      </Column>
      {/* Survey date and FTA status stay placeholders until the FTA contract seam (S11/#1251). */}
      <Column max={2} xlg={2} lg={2} md={4} sm={4}>
        <ReadonlyInput label="Survey date">
          <EmptyValueTag value={null} />
        </ReadonlyInput>
      </Column>
      <Column max={3} xlg={3} lg={3} md={4} sm={4}>
        <ReadonlyInput label="FTA status">
          <EmptyValueTag value={null} />
        </ReadonlyInput>
      </Column>
      <Column max={3} xlg={3} lg={3} md={4} sm={4}>
        <ReadonlyInput label="Last updated">
          {blockDetails?.updatedAt ? (
            <DateTag date={blockDetails.updatedAt} format="DD" />
          ) : (
            <EmptyValueTag value={null} />
          )}
        </ReadonlyInput>
      </Column>
    </Grid>
  </Tile>
);

export default BlockDetailsSummary;
