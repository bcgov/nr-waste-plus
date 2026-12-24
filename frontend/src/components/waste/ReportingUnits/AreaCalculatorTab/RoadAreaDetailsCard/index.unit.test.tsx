import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';

import { PreferenceProvider } from '@/context/preference/PreferenceProvider';

import RoadAreaDetailsCard from './index';

import type { RoadSectionRow, RoadWidths } from '../types';

/**
 * Renders the card inside the providers its table needs.
 *
 * `TableResource` reads the saved column set through `usePreference`, so the
 * card cannot render without `PreferenceProvider`, which itself queries.
 *
 * @param ui - The card element.
 * @returns The Testing Library render result.
 */
const renderCard = (ui: ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={queryClient}>
      <PreferenceProvider>{ui}</PreferenceProvider>
    </QueryClientProvider>,
  );
};

/** Empty widths, meaning "not entered". */
const EMPTY_WIDTHS: RoadWidths = {
  averageBuiltRoadSurfaceWidthM: '',
  totalExternalRoadRowWidthM: '',
  totalInternalRoadPermitRowWidthM: '',
};

/**
 * The card is display-only in this pass, so it holds no state: sections and
 * widths both arrive as props (D-022 revised, plus the TableResource swap).
 *
 * @param props - Initial widths and sections.
 * @returns The card.
 */
const Harness = ({
  initialWidths = EMPTY_WIDTHS,
  initialSections = [],
}: {
  initialWidths?: RoadWidths;
  initialSections?: RoadSectionRow[];
}) => (
  <RoadAreaDetailsCard
    sections={initialSections}
    widths={initialWidths}
    cuttingAuthorityOptions={[]}
  />
);

describe('RoadAreaDetailsCard', () => {
  it('shouldRenderTheCapturedHeader_andHelperCopy', () => {
    renderCard(<Harness />);

    expect(screen.getByRole('heading', { level: 2, name: 'Road area details' })).toBeTruthy();
    expect(
      screen.getByText(
        'Use the Road Lengths and Areas table to enter average road surface widths and section lengths',
      ),
    ).toBeTruthy();
  });

  it('shouldRenderTheRoadSectionsTable', () => {
    renderCard(<Harness />);

    expect(screen.getByRole('heading', { name: 'Road lengths and areas' })).toBeTruthy();
    // TableResource renders its empty section instead of a table when there are
    // no rows, so there is no item range to assert here.
    expect(screen.getByText('No results')).toBeTruthy();
  });

  describe('road widths', () => {
    it('shouldRenderReadOnlyWidths_inFormMode_becauseTheTableHasNoWidthColumn', () => {
      renderCard(
        <Harness
          initialWidths={{
            averageBuiltRoadSurfaceWidthM: '5',
            totalExternalRoadRowWidthM: '20',
            totalInternalRoadPermitRowWidthM: '0',
          }}
        />,
      );

      // Figma 161:25109 shows all three as values and 161:25140 collects no
      // width, so the card displays rather than accepts them. Scoped to the
      // ReadonlyInput test ids because the pagination control also renders
      // "10/20/30" option text.
      expect(screen.getByText('Average built road surface width (m)')).toBeTruthy();
      expect(
        screen.getByTestId('card-item-content-road-width-averagebuiltroadsurfacewidthm')
          .textContent,
      ).toBe('5');
      expect(
        screen.getByTestId('card-item-content-road-width-totalexternalroadrowwidthm').textContent,
      ).toBe('20');
      expect(
        screen.getByTestId('card-item-content-road-width-totalinternalroadpermitrowwidthm')
          .textContent,
      ).toBe('0');
      expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('shouldRenderThePlaceholder_forAnEmptyWidth_neverACoercedZero', () => {
      renderCard(
        <Harness
          initialWidths={{
            averageBuiltRoadSurfaceWidthM: '4.5',
            totalExternalRoadRowWidthM: '2',
            totalInternalRoadPermitRowWidthM: '',
          }}
        />,
      );

      expect(screen.getByText('Average built road surface width (m)')).toBeTruthy();
      expect(screen.getByText('Total external road RoW width (m)')).toBeTruthy();
      expect(
        screen.getByText('Total internal road permit or other timbermark RoW width (m)'),
      ).toBeTruthy();
      expect(screen.getByText('4.5')).toBeTruthy();
      expect(screen.getByText('2')).toBeTruthy();
      // Empty width renders the ReadonlyInput placeholder, never a coerced 0.
      expect(screen.getByText('--')).toBeTruthy();
      expect(screen.queryByRole('textbox')).toBeNull();
    });
  });
});
