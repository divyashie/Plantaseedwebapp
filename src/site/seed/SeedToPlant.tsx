import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './seed.css';

/**
 * Scroll-driven 3D "seed to bloom" story.
 * The section is tall; the canvas sticks while you scroll through it,
 * and scroll position drives the growth. three.js is loaded lazily so
 * it doesn't slow down the first paint of the page.
 */

const STAGES = [
  { at: 0.0, eyebrow: '01 · Plant', title: <>Every garden starts <em>small</em></>, body: 'One seed, a handful of good soil, and a little faith.' },
  { at: 0.2, eyebrow: '02 · Root', title: <>First it grows <em>down</em></>, body: 'Before anything shows above ground, roots quietly get to work.' },
  { at: 0.42, eyebrow: '03 · Rise', title: <>Then it reaches for the <em>light</em></>, body: 'Seed leaves open, the stem climbs, true leaves unfurl.' },
  { at: 0.78, eyebrow: '04 · Bloom', title: <>And one day, it <em>blooms</em></>, body: 'Grown by hand in Cascavelle. Ready for your garden.' },
];

function stageIndex(p: number) {
  let i = 0;
  STAGES.forEach((s, idx) => { if (p >= s.at) i = idx; });
  return i;
}

export default function SeedToPlant() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = sectionRef.current;
    if (!canvas || !section) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let api: { setProgress: (p: number) => void; setPointer: (x: number, y: number) => void; dispose: () => void } | null = null;
    let cancelled = false;

    const read = () => {
      const r = section.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / total));
      setProgress(p);
      api?.setProgress(p);
    };

    const onPointer = (e: PointerEvent) => {
      api?.setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };

    import('./seedScene')
      .then(({ createSeedScene }) => {
        if (cancelled) return;
        try {
          api = createSeedScene(canvas, { reducedMotion: reduced });
          read();
        } catch {
          setFailed(true); // no WebGL — show the photo fallback
        }
      })
      .catch(() => setFailed(true));

    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('resize', read);
    window.addEventListener('pointermove', onPointer, { passive: true });
    read();

    return () => {
      cancelled = true;
      window.removeEventListener('scroll', read);
      window.removeEventListener('resize', read);
      window.removeEventListener('pointermove', onPointer);
      api?.dispose();
    };
  }, []);

  const active = stageIndex(progress);

  return (
    <section className="ps-grow" ref={sectionRef} aria-label="From seed to bloom">
      <div className="ps-grow-sticky">
        {failed ? (
          <img className="ps-grow-fallback" src="/images/hero/pink-hibiscus-garden.jpg" alt="A pink hibiscus in bloom" />
        ) : (
          <canvas ref={canvasRef} className="ps-grow-canvas" aria-hidden="true" />
        )}

        <div className="ps-grow-copy">
          {STAGES.map((s, i) => (
            <div key={i} className={`ps-grow-stage${i === active ? ' is-on' : ''}`} aria-hidden={i !== active}>
              <span className="ps-eyebrow">{s.eyebrow}</span>
              <h2 className="ps-h2">{s.title}</h2>
              <p className="ps-lede">{s.body}</p>
              {i === STAGES.length - 1 && (
                <Link className="ps-btn" to="/plants">Browse the plants</Link>
              )}
            </div>
          ))}
        </div>

        <div className="ps-grow-rail" aria-hidden="true">
          <div className="ps-grow-rail-fill" style={{ transform: `scaleY(${progress})` }} />
          {STAGES.map((s, i) => (
            <span key={i} className={`ps-grow-dot${progress >= s.at ? ' is-on' : ''}`} style={{ top: `${s.at * 100}%` }} />
          ))}
        </div>

        <div className={`ps-grow-hint${progress > 0.03 ? ' is-gone' : ''}`} aria-hidden="true">
          Scroll to grow ↓
        </div>
      </div>
    </section>
  );
}
