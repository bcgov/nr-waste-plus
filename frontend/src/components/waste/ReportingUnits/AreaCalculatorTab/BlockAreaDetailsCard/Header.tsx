import { Column, Grid } from '@carbon/react';
import { type FC } from 'react';

/**
 * Shared heading for the Block-area details twins.
 *
 * Keeps the title, helper text, and the `aria-labelledby` anchor in one place
 * so the form and read-only views cannot drift apart, and puts the heading on
 * the first-tab `detail-header-grid` so it lines up with the other cards.
 *
 * @returns The block-area details heading block.
 */
const BlockAreaDetailsHeader: FC = () => (
  <Grid className="detail-header-grid block-area-details-card__header-grid">
    <Column lg={12} md={8} sm={4} className="block-area-details-card__title-column">
      <h2 id="block-area-details-heading" className="block-area-details-card__title">
        Block area details
      </h2>
      <p className="block-area-details-card__helper">
        Complete all fields and click Save before leaving this tab
      </p>
    </Column>
  </Grid>
);

export default BlockAreaDetailsHeader;
