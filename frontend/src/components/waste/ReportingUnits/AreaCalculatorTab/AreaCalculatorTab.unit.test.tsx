import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import AreaCalculatorTab, { buildAreaCalculatorModel } from './index';

import type { AreaCalculatorModel } from './types';

const emptyModel: AreaCalculatorModel = {
  blockRows: [],
  roadSections: [],
  roadWidths: {
    averageBuiltRoadSurfaceWidthM: '',
    totalExternalRoadRowWidthM: '',
    totalInternalRoadPermitRowWidthM: '',
  },
  mode: 'form',
};

describe('resolveAreaCalculatorMode (mode matrix)', () => {
  it.each([
    ['DRAFT', true, false, 'form'],
    ['REJECTED', true, false, 'form'],
    ['REJECTED', false, false, 'form'],
    ['SUBMITTED', true, false, 'read-only'],
    ['SUBMITTED', false, false, 'read-only'],
    ['submitted', true, false, 'read-only'],
    ['APPROVED', true, false, 'read-only'],
    ['CANCELLED', true, false, 'read-only'],
    ['SOMETHING_NEW', true, false, 'read-only'],
    ['DRAFT', true, true, 'read-only'],
    [undefined, true, false, 'form'],
    [undefined, false, false, 'read-only'],
    [null, true, false, 'form'],
  ] as const)('state=%s draft=%s isLegacy=%s resolves %s', (state, draft, isLegacy, expected) => {
    const model = buildAreaCalculatorModel({
      state,
      draft,
      isLegacy,
      wasteAssessmentAreaSummary: null,
    });

    expect(model.mode).toBe(expected);
  });
});

describe('buildAreaCalculatorModel (block details adapter)', () => {
  it('maps prefilled marks to block rows without inventing values', () => {
    const model = buildAreaCalculatorModel({
      state: 'DRAFT',
      draft: true,
      isLegacy: false,
      wasteAssessmentAreaSummary: {
        primary: { timberMarkId: 'TM-PRIMARY', netWasteAreaHa: null },
        secondary: [{ timberMarkId: 'TM-SECONDARY', netWasteAreaHa: 1.23 }],
        totalNetWasteAreaHa: 1.23,
      },
    });

    expect(model.blockRows).toHaveLength(2);
    expect(model.blockRows[0]).toMatchObject({
      blockMarkSequenceNo: null,
      markLabel: 'TM-PRIMARY',
      source: 'FTA_PREFILL',
      startingAreaHa: '',
      netWasteAreaHa: null,
      warnings: [],
    });
    expect(model.blockRows[1]).toMatchObject({
      markLabel: 'TM-SECONDARY',
      netWasteAreaHa: '1.23',
    });
    expect(model.blockRows[0].id).not.toBe(model.blockRows[1].id);
  });

  it('keeps missing numbers as empty text or null, never 0', () => {
    const model = buildAreaCalculatorModel({
      state: 'DRAFT',
      draft: true,
      isLegacy: false,
      wasteAssessmentAreaSummary: {
        primary: { timberMarkId: undefined, netWasteAreaHa: undefined },
      },
    });

    expect(model.blockRows[0].startingAreaHa).toBe('');
    expect(model.blockRows[0].netWasteAreaHa).toBeNull();
    expect(model.blockRows[0].warnings).toHaveLength(1);
  });

  it('returns empty-safe defaults when there is no summary', () => {
    const model = buildAreaCalculatorModel({
      state: undefined,
      draft: true,
      isLegacy: false,
      wasteAssessmentAreaSummary: null,
    });

    expect(model.blockRows).toEqual([]);
    expect(model.roadSections).toEqual([]);
    expect(model.roadWidths).toEqual({
      averageBuiltRoadSurfaceWidthM: '',
      totalExternalRoadRowWidthM: '',
      totalInternalRoadPermitRowWidthM: '',
    });
  });
});

describe('AreaCalculatorTab', () => {
  it('renders an empty model without crashing', () => {
    render(<AreaCalculatorTab model={emptyModel} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Area calculator' })).toBeTruthy();
    expect(screen.getByText('No block area rows yet.')).toBeTruthy();
    expect(screen.getByText('No road sections yet.')).toBeTruthy();
    const widths = screen.getByRole('region', { name: 'Road widths' });
    expect(within(widths).getAllByText('-')).toHaveLength(3);
  });

  it('shows the editable tag in form mode', () => {
    render(<AreaCalculatorTab model={emptyModel} />);

    expect(screen.getByText('Editable')).toBeTruthy();
    expect(screen.queryByText('Read only')).toBeNull();
  });

  it('shows the read-only tag in read-only mode', () => {
    render(<AreaCalculatorTab model={{ ...emptyModel, mode: 'read-only' }} />);

    expect(screen.getByText('Read only')).toBeTruthy();
    expect(screen.queryByText('Editable')).toBeNull();
  });

  it('renders supplied rows through the block area details card, road sections and widths', () => {
    render(
      <AreaCalculatorTab
        model={{
          blockRows: [
            {
              id: 'row-1',
              blockMarkSequenceNo: 7,
              markLabel: '75/1AD',
              source: 'MANUAL',
              startingAreaHa: '10',
              areaHa: '9.5',
              netWasteAreaHa: '9.5',
              warnings: ['Check area'],
            },
          ],
          roadSections: [
            {
              id: 'road-1',
              roadName: 'Main road',
              accountedForInStartingArea: 'Yes',
              cuttingAuthorityMarkSequenceNo: '1',
              sectionStartM: '0',
              sectionEndM: '120',
              oneSidedOrTwoSided: 'Two-sided',
              roadSurfaceStatus: 'Built',
            },
          ],
          roadWidths: {
            averageBuiltRoadSurfaceWidthM: '4.5',
            totalExternalRoadRowWidthM: '2',
            totalInternalRoadPermitRowWidthM: '1',
          },
          mode: 'read-only',
        }}
      />,
    );

    expect(screen.getByText('75/1AD')).toBeTruthy();
    expect(screen.getByText('9.5')).toBeTruthy();
    expect(screen.getByText('Check area')).toBeTruthy();
    expect(screen.getByText('Starting area from FTA (ha)')).toBeTruthy();
    expect(screen.getByText('Main road')).toBeTruthy();
    expect(screen.getByText('0–120 m')).toBeTruthy();
    const widths = screen.getByRole('region', { name: 'Road widths' });
    expect(within(widths).getByText('4.5')).toBeTruthy();
    expect(within(widths).getByText('2')).toBeTruthy();
    expect(within(widths).getByText('1')).toBeTruthy();
  });

  it('keeps block area edits in local rows state seeded from the model', async () => {
    const user = userEvent.setup();
    render(
      <AreaCalculatorTab
        model={{
          ...emptyModel,
          blockRows: [
            {
              id: 'row-1',
              blockMarkSequenceNo: 1,
              markLabel: '75/1AD',
              source: 'MANUAL',
              startingAreaHa: '',
              warnings: [],
            },
          ],
        }}
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Starting area from FTA (ha)' });
    await user.type(input, '3.5');

    expect((input as HTMLInputElement).value).toBe('3.5');
  });
});
