import React, { useMemo, useState } from 'react';
import Finder from '../Finder';
import PlantCard from '../PlantCard';
import { contact, PageHead, shopPlants, usePageSeo, waLink } from '../shared';

type Sort = 'garden' | 'name' | 'price-asc' | 'price-desc';

const CATEGORIES = Array.from(new Set(shopPlants.map((p) => p.category)));

export default function Shop() {
  usePageSeo(
    'Plants for sale',
    `Browse ${shopPlants.length} hand-grown plants from Danielle’s garden. Add them to your basket and order on WhatsApp; pickup at ${contact.pickupLocation}.`,
    '/plants',
  );

  const [search, setSearch] = useState('');
  const [cat, setCat] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>('garden');

  const list = useMemo(() => {
    const term = search.trim().toLowerCase();
    const found = shopPlants.filter(
      (p) =>
        (!cat || p.category === cat) &&
        (!term || [p.title, p.description, p.category].some((s) => s.toLowerCase().includes(term))),
    );
    if (sort === 'name') return [...found].sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'price-asc') return [...found].sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') return [...found].sort((a, b) => b.price - a.price);
    return found;
  }, [search, cat, sort]);

  return (
    <>
      <PageHead
        eyebrow="The shop"
        title="Plants ready for a new home"
        lede={`Every plant is grown by hand in Cascavelle. Fill your basket, send it to Danielle on WhatsApp, then pay by Juice or cash when you pick up at ${contact.pickupLocation}.`}
      />

      <section className="ps-section ps-section--top">
        <div className="ps-wrap">
          <div className="ps-toolbar" role="search">
            <label className="ps-search">
              <span className="ps-sr">Search plants</span>
              <svg className="ps-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search orchid, jade, pothos…" />
            </label>
            <div className="ps-filters" role="group" aria-label="Category">
              <button type="button" className={!cat ? 'is-on' : ''} aria-pressed={!cat} onClick={() => setCat(null)}>
                All
              </button>
              {CATEGORIES.map((c) => (
                <button key={c} type="button" className={cat === c ? 'is-on' : ''} aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>
                  {c}
                </button>
              ))}
            </div>
            <label className="ps-sort">
              <span>Sort</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="garden">Garden picks</option>
                <option value="name">Name A–Z</option>
                <option value="price-asc">Price, low to high</option>
                <option value="price-desc">Price, high to low</option>
              </select>
            </label>
          </div>

          <p className="ps-count" aria-live="polite">
            {list.length === shopPlants.length ? `${list.length} plants` : `${list.length} of ${shopPlants.length} plants`}
          </p>

          {list.length ? (
            <div className="ps-grid">
              {list.map((p, i) => (
                <PlantCard key={p.slug} plant={p} index={i} />
              ))}
            </div>
          ) : (
            <div className="ps-empty">
              <p>No plants match that search.</p>
              <button type="button" className="ps-btn ps-btn--ghost" onClick={() => { setSearch(''); setCat(null); }}>
                Show all plants
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="ps-section ps-section--tint">
        <div className="ps-wrap">
          <Finder />
        </div>
      </section>

      <section className="ps-section">
        <div className="ps-wrap">
          <div className="ps-callout ps-rv">
            <div>
              <span className="ps-eyebrow">Starting from scratch?</span>
              <h2 className="ps-h2">Let Danielle put a starter bundle together</h2>
              <p>Tell her about your space and she’ll pair a statement plant with an easy companion or two, with care tips included.</p>
            </div>
            <a className="ps-btn" href={waLink('Hi Danielle! I’d love help building a starter garden bundle for my home.')} target="_blank" rel="noopener noreferrer">
              Ask for a bundle
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
