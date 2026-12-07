import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { products } from '../../lib/content';
import { loadViewer } from '../PlantModel';
import hotspots from './hotspots.json';
import gifts from './gifts.json';
import { festive, festiveOn, huntCode, huntOn, useHunt } from '../festive';
import { waBase } from '../shared';
import './garden.css';

/**
 * "Danielle's Garden Corner": a garden built in Blender around the shop's
 * own plants. Visitors first see a realistic render; "Explore in 3D" loads
 * the interactive garden, where each plant carries a tag that opens its page.
 */

const GARDEN_SRC = festiveOn ? '/models/garden-festive.glb' : '/models/garden.glb';
// 2400x1000 full-width banner, 1000x1250 for phones; Christmas versions in season
const POSTER = festiveOn ? '/images/garden/garden-festive.jpg' : '/images/garden/garden-corner.jpg';
const POSTER_TALL = festiveOn ? '/images/garden/garden-festive-tall.jpg' : '/images/garden/garden-corner-tall.jpg';

type Gift = { id: string; position: number[] };
const GIFTS = gifts as Gift[];

function HuntPanel({ found, onClose }: { found: number; onClose: () => void }) {
  const code = huntCode();
  const msg = `Hi Danielle! I found all ${GIFTS.length} presents hidden in your garden 🎁 My code is ${code}.`;
  return (
    <div className="ps-hunt-win" role="dialog" aria-label="You found all the presents">
      <p className="ps-hunt-win-kicker">{found} of {GIFTS.length} found</p>
      <h3>You found every present!</h3>
      <p>
        Your prize: <strong>{festive.huntPrize}</strong>. Send Danielle your code on WhatsApp to claim it.
      </p>
      <p className="ps-hunt-code">{code}</p>
      <a className="ps-btn ps-btn--wa" href={`${waBase}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer">
        Claim on WhatsApp
      </a>
      <button type="button" className="ps-hunt-close" onClick={onClose}>
        Keep exploring
      </button>
    </div>
  );
}

type Spot = { slug: string; position: number[]; hasModel: boolean };

export default function GardenTour() {
  const navigate = useNavigate();
  const openPlant = (slug: string) => navigate(`/plants/${slug}`);
  const [mode, setMode] = useState<'poster' | 'loading' | '3d'>('poster');
  const [failed, setFailed] = useState(false);
  const hunt = useHunt(GIFTS.length);
  const [showWin, setShowWin] = useState(false);
  const findGift = (id: string) => {
    if (hunt.mark(id) && hunt.found.length + 1 >= GIFTS.length) setShowWin(true);
  };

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
              {huntOn
                ? GIFTS.map((g, i) => {
                    const got = hunt.found.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        slot={`hotspot-gift-${g.id}`}
                        className={`ps-hunt-gift${got ? ' is-found' : ''}`}
                        data-position={`${g.position[0]}m ${g.position[1]}m ${g.position[2]}m`}
                        type="button"
                        aria-label={got ? `Present ${i + 1}, found` : `Hidden present ${i + 1}`}
                        onClick={() => findGift(g.id)}
                      >
                        {got ? <span aria-hidden="true">★</span> : null}
                      </button>
                    );
                  })
                : null}
            </model-viewer>
          ) : (
            <>
              <picture>
                <source media="(max-width: 760px)" srcSet={POSTER_TALL} />
                {/* in season the poster shows the presents too: tapping it opens the 3D hunt */}
                <img
                  onClick={huntOn && mode === 'poster' ? () => setMode('loading') : undefined}
                  className={`ps-gtour-poster${huntOn ? ' ps-gtour-poster--tap' : ''}`}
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
                {mode === 'loading' ? 'Opening the garden…' : huntOn ? 'Start the present hunt in 3D' : 'Explore the garden in 3D'}
              </button>
              {failed ? <p className="ps-gtour-note">3D isn't available on this device, but every plant is listed below.</p> : null}
            </>
          )}
          {mode === '3d' ? <p className="ps-gtour-hint">Drag to look around · pinch to zoom · tap a plant{huntOn ? ' · tap a gold present' : ''}</p> : null}
          {huntOn && mode === '3d' ? (
            <p className="ps-hunt-count" aria-live="polite">
              <span aria-hidden="true">🎁</span> {hunt.found.length} of {GIFTS.length} presents found
              {hunt.done && !showWin ? (
                <button type="button" onClick={() => setShowWin(true)}>See your prize</button>
              ) : null}
            </p>
          ) : null}
          {showWin ? <HuntPanel found={hunt.found.length} onClose={() => setShowWin(false)} /> : null}
        </div>

      {huntOn ? (
        <div className="ps-wrap ps-hunt-intro">
          <h2>{festive.huntTitle}</h2>
          <p>
            Open the garden in 3D and look around: behind pots, under the table, by the pool. Tap each gold present you
            spot. Find all {GIFTS.length} and you win <strong>{festive.huntPrize}</strong>.
          </p>
        </div>
      ) : null}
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
