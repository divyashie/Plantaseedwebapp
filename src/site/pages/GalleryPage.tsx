import React, { useCallback, useEffect, useState } from 'react';
import { PageHead, usePageSeo } from '../shared';

const PHOTOS = [
  { title: 'Pink hibiscus garden', image: '/images/gallery/pink-hibiscus-garden.jpg' },
  { title: 'Yellow dancing lady orchid', image: '/images/gallery/yellow-dancing-lady-orchid-closeup.jpg' },
  { title: 'Red amaryllis flowers', image: '/images/gallery/red-amaryllis-flowers.jpg' },
  { title: 'Potted plants collection', image: '/images/gallery/potted-plants-collection.jpg' },
  { title: 'Flowering vegetable plants', image: '/images/gallery/flowering-vegetable-plants.jpg' },
  { title: 'Mixed flowering plants garden', image: '/images/gallery/mixed-flowering-plants-garden.jpg' },
  { title: 'Vegetable garden beds', image: '/images/gallery/vegetable-garden-beds.jpg' },
  { title: 'Garden pathway plants', image: '/images/gallery/garden-pathway-plants.jpg' },
  { title: 'Fresh green lettuce', image: '/images/gallery/fresh-green-lettuce.jpg' },
  { title: 'Fresh mulberries branch', image: '/images/gallery/fresh-mulberries-branch.jpg' },
];

export default function GalleryPage() {
  usePageSeo('Gallery', 'Photos from Danielle’s garden in Cascavelle, Mauritius: hibiscus, orchids, vegetables and more.', '/gallery');
  const [open, setOpen] = useState<number | null>(null);

  const step = useCallback((d: number) => setOpen((i) => (i === null ? i : (i + d + PHOTOS.length) % PHOTOS.length)), []);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, step]);

  return (
    <>
      <PageHead eyebrow="From the garden" title="What’s blooming in Cascavelle" lede="A look around Danielle’s garden through the seasons." />

      <section className="ps-section ps-section--top">
        <div className="ps-wrap">
          <ul className="ps-gallery">
            {PHOTOS.map((p, i) => (
              <li key={p.image} className="ps-rv">
                <button type="button" onClick={() => setOpen(i)} aria-label={`Open photo: ${p.title}`}>
                  <img src={p.image} alt={p.title} loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {open !== null ? (
        <div className="ps-lightbox" role="dialog" aria-modal="true" aria-label={PHOTOS[open].title} onClick={() => setOpen(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={PHOTOS[open].image} alt={PHOTOS[open].title} />
            <figcaption>{PHOTOS[open].title}</figcaption>
          </figure>
          <button type="button" className="ps-lightbox-btn is-prev" onClick={(e) => { e.stopPropagation(); step(-1); }} aria-label="Previous photo">
            ‹
          </button>
          <button type="button" className="ps-lightbox-btn is-next" onClick={(e) => { e.stopPropagation(); step(1); }} aria-label="Next photo">
            ›
          </button>
          <button type="button" className="ps-lightbox-btn is-close" onClick={() => setOpen(null)} aria-label="Close">
            ×
          </button>
        </div>
      ) : null}
    </>
  );
}
