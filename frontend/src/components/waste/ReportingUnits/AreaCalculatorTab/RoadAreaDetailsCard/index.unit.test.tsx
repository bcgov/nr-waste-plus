import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import RoadAreaDetailsCard from './index';

import type { RoadSectionRow, RoadWidths } from '../types';

/** Empty widths, meaning "not entered". */
const EMPTY_WIDTHS: RoadWidths = {
  averageBuiltRoadSurfaceWidthM: '',
  totalExternalRoadRowWidthM: '',
  totalInternalRoadPermitRowWidthM: '',
};

/**
 * Stateful wrapper so width edits round-trip through the callbacks.
 *
 * @param props - Initial widths, mode and sections.
 * @returns The card wired to local state.
 */
const Harness = ({
  initialWidths = EMPTY_WIDTHS,
  initialSections = [],
  mode = 'form',
}: {
  initialWidths?: RoadWidths;
  initialSections?: RoadSectionRow[];
  mode?: 'form' | 'read-only';
}) => {
  const [widths, setWidths] = useState(initialWidths);
  const [sections, setSections] = useState(initialSections);

  return (
    <RoadAreaDetailsCard
      sections={sections}
      widths={widths}
      mode={mode}
      cuttingAuthorityOptions={[]}
      onSectionsChange={setSections}
      onWidthsChange={setWidths}
    />
  );
};

describe('RoadAreaDetailsCard', () => {
  it('shouldRenderTheCapturedHeader_andHelperCopy', () => {
    render(<Harness />);

    expect(screen.getByRole('heading', { level: 2, name: 'Road area details' })).toBeTruthy();
    expect(
      screen.getByText(
        'Use the Road Lengths and Areas table to enter average road surface widths and section lengths',
      ),
    ).toBeTruthy();
  });

  it('shouldRenderTheRoadSectionsTable', () => {
    render(<Harness />);

    expect(screen.getByRole('table', { name: 'Road lengths and areas' })).toBeTruthy();
    expect(screen.getByText('0 of 0 items')).toBeTruthy();
  });

  describe('road widths', () => {
    it('shouldRenderEditableInputs_inFormMode_andRoundTripEdits', async () => {
      const user = userEvent.setup();
      render(<Harness />);

      const average = screen.getByRole('textbox', {
        name: 'Average built road surface width (m)',
      });
      expect(
        screen.getByRole('textbox', { name: 'Total external road RoW width (m)' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('textbox', {
          name: 'Total internal road permit or other timbermark RoW width (m)',
        }),
      ).toBeTruthy();

      await user.type(average, '4.5');

      expect((average as HTMLInputElement).value).toBe('4.5');
    });

    it('shouldUpdateOnlyTheEditedWidth', async () => {
      const user = userEvent.setup();
      render(<Harness />);

      const external = screen.getByRole('textbox', {
        name: 'Total external road RoW width (m)',
      });
      await user.type(external, '2');

      expect((external as HTMLInputElement).value).toBe('2');
      expect(
        (
          screen.getByRole('textbox', {
            name: 'Average built road surface width (m)',
          }) as HTMLInputElement
        ).value,
      ).toBe('');
    });

    it('shouldRenderSummaries_inReadOnlyMode_withoutEditableControls', () => {
      render(
        <Harness
          mode="read-only"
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
