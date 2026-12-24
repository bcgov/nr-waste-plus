import { render, screen } from '@testing-library/react';
import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';

import BlockDetailsSummary from './index';

import type { ReportingUnitDto } from '@/types/reportingUnit.types';

const reportingUnit: ReportingUnitDto = {
  id: 468,
  client: { code: '00002022', description: 'Canadian Forest Products Ltd.' },
  clientStatus: { code: 'ACT', description: 'Active' },
  grade: { code: 'IN', description: 'Interior' },
  sampling: { code: 'DA', description: 'District Average' },
  district: { code: 'DKM', description: 'Coast Mountains District' },
};

const rowOneSlots = [
  { label: 'Client name', testId: 'card-item-content-client-name' },
  { label: 'Client ID', testId: 'card-item-content-client-id' },
  { label: 'District', testId: 'card-item-content-district' },
  { label: 'Grades', testId: 'card-item-content-grades' },
  { label: 'Sampling option', testId: 'card-item-content-sampling-option' },
] as const;

const rowTwoSlots = [
  { label: 'Licence No.', testId: 'card-item-content-licence-no.' },
  { label: 'Cutting permit', testId: 'card-item-content-cutting-permit' },
  { label: 'Timber mark', testId: 'card-item-content-timber-mark' },
  { label: 'Secondary mark', testId: 'card-item-content-secondary-mark' },
  { label: 'Survey date', testId: 'card-item-content-survey-date' },
  { label: 'FTA status', testId: 'card-item-content-fta-status' },
  { label: 'Last updated', testId: 'card-item-content-last-updated' },
] as const;

describe('BlockDetailsSummary', () => {
  it('renders exactly the twelve labels from Figma 273:33930', () => {
    render(<BlockDetailsSummary data={reportingUnit} />);

    const allSlots = [...rowOneSlots, ...rowTwoSlots];
    expect(screen.getAllByRole('term')).toHaveLength(allSlots.length);
    expect(screen.getAllByRole('definition')).toHaveLength(allSlots.length);

    for (const { label } of allSlots) {
      expect(screen.getByRole('term', { name: label })).toBeTruthy();
    }
  });

  it('renders row 1 values from the reporting unit', () => {
    render(<BlockDetailsSummary data={reportingUnit} />);

    expect(screen.getByTestId('card-item-content-client-name').textContent).toBe(
      'Canadian Forest Products Ltd.',
    );
    expect(screen.getByTestId('card-item-content-client-id').textContent).toBe('00002022');
    expect(screen.getByTestId('card-item-content-district').textContent).toBe(
      'DKM - Coast Mountains District',
    );
    expect(screen.getByTestId('card-item-content-grades').textContent).toBe('Interior');
    expect(screen.getByTestId('card-item-content-sampling-option').textContent).toBe(
      'DA - District Average',
    );
  });

  it('renders a dash placeholder for every row 2 slot', () => {
    render(<BlockDetailsSummary data={reportingUnit} />);

    for (const { testId } of rowTwoSlots) {
      expect(screen.getByTestId(testId).textContent).toBe('-');
    }
  });

  it('renders supplied block identity and update values', () => {
    render(
      <BlockDetailsSummary
        data={reportingUnit}
        blockDetails={{
          licenseNumber: 'A00123',
          cuttingPermit: '75',
          timberMark: '75/1AD',
          secondaryTimberMarks: [{ mark: 'RT0001' }],
          updatedAt: '2026-01-15T10:30:00Z',
        }}
      />,
    );

    expect(screen.getByTestId('card-item-content-licence-no.').textContent).toBe('A00123');
    expect(screen.getByTestId('card-item-content-cutting-permit').textContent).toBe('75');
    expect(screen.getByTestId('card-item-content-timber-mark').textContent).toBe('75/1AD');
    expect(screen.getByTestId('card-item-content-secondary-mark').textContent).toBe('RT0001');
    expect(screen.getByTestId('card-item-content-last-updated').textContent).toBe(
      DateTime.fromISO('2026-01-15T10:30:00Z').toFormat('DD'),
    );
    // Still blocked on the FTA contract seam (S11/#1251).
    expect(screen.getByTestId('card-item-content-survey-date').textContent).toBe('-');
    expect(screen.getByTestId('card-item-content-fta-status').textContent).toBe('-');
  });

  it('lists every secondary mark in payload order and falls back to timberMark', () => {
    render(
      <BlockDetailsSummary
        data={reportingUnit}
        blockDetails={{
          licenseNumber: null,
          cuttingPermit: null,
          timberMark: null,
          secondaryTimberMarks: [{ mark: 'RT0001' }, { timberMark: 'RT0002' }, {}],
          updatedAt: null,
        }}
      />,
    );

    expect(screen.getByTestId('card-item-content-secondary-mark').textContent).toBe(
      'RT0001, RT0002',
    );
  });

  it('does not render the retired Created on slot', () => {
    render(<BlockDetailsSummary data={reportingUnit} />);

    expect(screen.queryByRole('term', { name: 'Created on' })).toBeNull();
    expect(screen.queryByTestId('card-item-content-created-on')).toBeNull();
  });
});
