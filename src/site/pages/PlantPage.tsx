import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '../cart';
import { getPlantTag, lightText, REGIONS, spaceText } from '../care';
import PlantCard from '../PlantCard';
import PlantModel from '../PlantModel';
import { contact, findPlant, MoreLink, plantWaMessage, price, shopPlants, usePageSeo, waLink, WhatsAppIcon } from '../shared';
import NotFound from './NotFound';

export default function PlantPage() {
  const { slug } = useParams();
  const plant = findPlant(slug);
  if (!plant) return <NotFound what="plant" />;
  // keyed so the 3D/photo toggle resets when moving between plants
  return <PlantDetail key={plant.slug} slug={plant.slug} />;
}

function PlantDetail({ slug }: { slug: string }) {
  const plant = findPlant(slug)!;
  const { add, qtyOf, setOpen } = useCart();
  const [view3d, setView3d] = useState(Boolean(plant.model));
  const tag = getPlantTag(plant);
  const n = qtyOf(plant.slug);

  usePageSeo(plant.title, `${plant.description} ${price(plant)}, hand-grown in Cascavelle, Mauritius.`, `/plants/${plant.slug}`, plant.image);

  const related = [
    ...shopPlants.filter((p) => p.slug !== plant.slug && p.category === plant.category),
    ...shopPlants.filter((p) => p.slug !== plant.slug && p.category !== plant.category),
  ].slice(0, 4);
  const tips = REGIONS.filter((r) => tag.regionTip?.[r.key]);

  return (
    <>
      <section className="ps-section ps-section--top">
        <div className="ps-wrap">
          <nav className="ps-crumbs" aria-label="Breadcrumb">
            <Link to="/plants">Plants</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{plant.title}</span>
          </nav>

          <div className="ps-detail">
            <div className={`ps-detail-media${view3d ? ' is-3d' : ''}`}>
              {view3d && plant.model ? (
                <PlantModel src={plant.model} poster={plant.image} alt={`3D model of ${plant.title}`} />
              ) : (
                <img src={plant.image} alt={plant.title} />
              )}
              {plant.model ? (
                <div className="ps-toggle" role="group" aria-label="Show">
                  <button type="button" className={view3d ? 'is-on' : ''} aria-pressed={view3d} onClick={() => setView3d(true)}>
                    3D
                  </button>
                  <button type="button" className={!view3d ? 'is-on' : ''} aria-pressed={!view3d} onClick={() => setView3d(false)}>
                    Photo
                  </button>
                </div>
              ) : null}
              {view3d ? <p className="ps-detail-hint">Drag to turn · pinch to zoom</p> : null}
            </div>

            <div className="ps-detail-info">
              <span className="ps-eyebrow">{plant.category}</span>
              <h1 className="ps-h1">{plant.title}</h1>
              <p className="ps-detail-price">{price(plant)}</p>
              <p className="ps-detail-desc">{plant.description}</p>

              <div className="ps-actions">
                <button type="button" className="ps-btn" onClick={() => add(plant)}>
                  {n ? `Add another (${n} in basket)` : 'Add to basket'}
                </button>
                {n ? (
                  <button type="button" className="ps-btn ps-btn--ghost" onClick={() => setOpen(true)}>
                    View basket
                  </button>
                ) : (
                  <a className="ps-btn ps-btn--ghost" href={waLink(plantWaMessage(plant))} target="_blank" rel="noopener noreferrer">
                    <WhatsAppIcon />
                    Ask Danielle
                  </a>
                )}
              </div>

              <dl className="ps-facts">
                <div>
                  <dt>Light</dt>
                  <dd>{lightText(tag)}</dd>
                </div>
                <div>
                  <dt>Water</dt>
                  <dd>{tag.water}</dd>
                </div>
                <div>
                  <dt>Care</dt>
                  <dd>{tag.skill}</dd>
                </div>
                <div>
                  <dt>Happy in</dt>
                  <dd>{spaceText(tag)}</dd>
                </div>
              </dl>

              {tips.length ? (
                <div className="ps-tips">
                  <h2>Growing it in Mauritius</h2>
                  <ul>
                    {tips.map((r) => (
                      <li key={r.key}>
                        <strong>{r.label}:</strong> {tag.regionTip![r.key]}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <p className="ps-detail-note">
                Pay by Juice or cash on pickup at {contact.pickupLocation}. Not sure it suits your space?{' '}
                <a href={waLink(plantWaMessage(plant))} target="_blank" rel="noopener noreferrer">
                  Message Danielle
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="ps-section ps-section--tint">
        <div className="ps-wrap">
          <div className="ps-section-head">
            <h2 className="ps-h2">You might also like</h2>
            <MoreLink to="/plants">All plants</MoreLink>
          </div>
          <div className="ps-grid">
            {related.map((p, i) => (
              <PlantCard key={p.slug} plant={p} index={i} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
