import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { products } from '../../lib/content';
import { loadViewer } from '../PlantModel';
import hotspots from './hotspots.json';
import './garden.css';

/**
 * "Danielle's Garden Corner": a garden built in Blender around the shop's
 * own plants. Visitors first see a realistic render; "Explore in 3D" loads
 * the interactive garden, where each plant carries a tag that opens its page.
 */

const GARDEN_SRC = '/models/garden.glb';
const POSTER = '/images/garden/garden-corner.jpg'; // 2400x1000, full-width banner
const POSTER_TALL = '/images/garden/garden-corner-tall.jpg'; // 1000x1250, phones

type Spot = { slug: string; position: number[]; hasModel: boolean };

export default function GardenTour() {
  const navigate = useNavigate();
  const openPlant = (slug: string) => navigate(`/plants/${slug}`);
  const [mode, setMode] = useState<'poster' | 'loading' | '3d'>('poster');
  const [failed, setFailed] = useState(false);

  const spots = useMemo(
    () =>
      (hotspots as Spot[])
        .map((s) => ({ ...s, plant: products.find((p) => p.slug === s.slug && p.available) }))
        .filter((s) => s.plant),
    [],
  );

  useEffect(() => {
    if (mode !== 'loading') return;
    let on = true;
    loadViewer()
      .then(() => on && setMode('3d'))
      .catch(() => {
        if (on) { setFailed(true); setMode('poster'); }
      });
    return () => { on = false; };
  }, [mode]);

  return (
    <section className="ps-gtour" id="garden" aria-label="3D garden">

        {/* className stays fixed: the scroll-reveal adds 'ps-in' outside React */}
        <div className="ps-gtour-stage ps-rv" data-mode={mode}>
          {mode === '3d' ? (
            <model-viewer
              class="ps-gtour-viewer"
              src={GARDEN_SRC}
              environment-image="neutral"
              poster={POSTER}
              alt="A 3D tour of Danielle's sunny garden corner with her plants for sale"
              camera-controls=""
              touch-action="pan-y"
              camera-orbit="0deg 76deg 9m"
              camera-target="2m 0.9m -1m"
              field-of-view="45deg"
              min-camera-orbit="-55deg 50deg 2.5m"
              max-camera-orbit="55deg 88deg 11m"
              min-field-of-view="25deg"
              interpolation-decay="120"
              shadow-intensity="0.8"
              exposure="1.05"
              tone-mapping="neutral"
            >
              {spots.map((s) => (
                <button
                  key={s.slug}
                  slot={`hotspot-${s.slug}`}
                  className="ps-gtour-tag"
                  data-position={`${s.position[0]}m ${s.position[1]}m ${s.position[2]}m`}
                  data-visibility-attribute="visible"
                  type="button"
                  onClick={() => openPlant(s.slug)}
                >
                  <span className="ps-gtour-dot" aria-hidden="true" />
                  <span className="ps-gtour-label">
                    {s.plant!.title}
                    <em>
                      {s.plant!.currency} {s.plant!.price}
                    </em>
                  </span>
                </button>
              ))}
            </model-viewer>
          ) : (
            <>
              <picture>
                <source media="(max-width: 760px)" srcSet={POSTER_TALL} />
                <img
                  className="ps-gtour-poster"
                  src={POSTER}
                  alt="Danielle's sunny garden with a plant-sale table, hanging baskets, a coconut palm and a tiled pool, rendered in Blender"
                  loading="lazy"
                />
              </picture>
              <button
                type="button"
                className="ps-btn ps-gtour-cta"
                onClick={() => setMode('loading')}
                disabled={mode === 'loading'}
              >
                {mode === 'loading' ? 'Opening the garden…' : 'Explore the garden in 3D'}
              </button>
              {failed ? <p className="ps-gtour-note">3D isn't available on this device, but every plant is listed below.</p> : null}
            </>
          )}
          {mode === '3d' ? <p className="ps-gtour-hint">Drag to look around · pinch to zoom · tap a plant</p> : null}
        </div>

      <div className="ps-wrap">
        <h2 className="ps-gtour-listh">The plants in this garden</h2>
        <ul className="ps-gtour-list" aria-label="Plants in this garden">
          {spots.map((s) => (
            <li key={s.slug}>
              <Link to={`/plants/${s.slug}`}>
                {s.plant!.title}
                <em>
                  {s.plant!.currency} {s.plant!.price}
                </em>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
