import React from 'react';
import GardenWalk from '../garden/GardenWalk';
import { PageHead, usePageSeo } from '../shared';

export default function GardenPage() {
  usePageSeo(
    'Danielle’s garden walk',
    'Take an evening walk through Danielle’s enchanted garden: a lantern-lit forest path past every plant she sells, ending at her blue pool. Tap any plant to see it up close.',
    '/garden',
    '/images/walk/walk-poster.jpg',
  );
  return (
    <>
      <PageHead
        eyebrow="Step into the garden"
        title="Danielle’s garden walk"
        lede="Follow the lantern-lit path through her enchanted garden. Every plant along the way is one you can take home: look around, walk on, and tap a plant to see it up close."
      />
      <GardenWalk />
    </>
  );
}
