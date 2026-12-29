import { type FC } from 'react';

import BlockAreaDetailsForm from './Form';
import './index.scss';
import BlockAreaDetailsReadOnly from './ReadOnly';

import type { BlockAreaDetailsCardProps } from './types';

export type { BlockAreaDetailsCardProps } from './types';

/**
 * Block area details card (issue #1623, S8a parity).
 *
 * First-tab twin pattern: read-only mode renders the summary view, form mode
 * renders an `@tanstack/react-form` that owns the row values (D-025 keeps
 * secondary marks editable without nested per-mark sections; D-026 pairs the
 * `Starting area from FTA (ha)` value with its Net/Gross basis). `initialRows`
 * seeds the card once — edits flow back as the complete next rows array
 * through `onChange`, which is what the tab reads for the advisory total
 * (D-016). Numeric values stay text: `''` is "not entered" and `0` is a
 * value; invalid values are kept and flagged, never clamped or truncated.
 */
const BlockAreaDetailsCard: FC<BlockAreaDetailsCardProps> = ({ mode, ...rest }) => {
  if (mode === 'read-only') {
    return <BlockAreaDetailsReadOnly {...rest} />;
  }

  return <BlockAreaDetailsForm {...rest} />;
};

export default BlockAreaDetailsCard;
