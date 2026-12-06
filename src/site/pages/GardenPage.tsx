import React from 'react';
import GardenTour from '../garden/GardenTour';
import { PageHead, usePageSeo } from '../shared';

export default function GardenPage() {
  usePageSeo(
    'Danielle’s garden in 3D',
    'Walk around Danielle’s sunny garden corner in 3D and tap any plant on the market table, in the hanging baskets or by the pool to see it up close.',
    '/garden',
    '/images/garden/garden-corner.jpg',
  );
  return (
    <>
      <PageHead
        eyebrow="Step into the garden"
        title="Danielle’s garden corner"
        lede="Every plant on the market table, in the hanging baskets and by the pool is one you can take home. Walk around, then tap a plant to see it up close."
      />
      <GardenTour />
    </>
  );
}
